const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createHash, createHmac, timingSafeEqual, randomBytes } = require("node:crypto");

const root = path.resolve(__dirname);
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
const tomtomKey = process.env.TOMTOM_TRAFFIC_API_KEY || process.env.TOMTOM_API_KEY || "";
const jwtSecret = process.env.AUTH_JWT_SECRET || randomBytes(32).toString("base64url");
let authUsers;
const collectorIntervalMs = Math.max(Number(process.env.TOMTOM_COLLECTOR_INTERVAL_MS || 300000), 30000);
const dataDirectory = path.join(root, "data");
const startedAt = process.hrtime.bigint();
const requestCounts = new Map();
const tomtomCollectionCounts = { success: 0, failure: 0 };
const authAudit = [];
fs.mkdirSync(dataDirectory, { recursive: true });
const database = new DatabaseSync(path.join(dataDirectory, "tomtom.sqlite"));
database.exec(`
  CREATE TABLE IF NOT EXISTS traffic_observations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    zone TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    current_speed REAL,
    free_flow_speed REAL,
    travel_time_seconds REAL,
    confidence REAL,
    raw_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_traffic_observations_zone_time
    ON traffic_observations(zone, observed_at);
  CREATE TABLE IF NOT EXISTS auth_users (
    username TEXT PRIMARY KEY,
    password_sha256 TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'operator', 'viewer'))
  );
  CREATE TABLE IF NOT EXISTS auth_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event TEXT NOT NULL,
    username TEXT NOT NULL,
    detail TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);
const columns = database.prepare("PRAGMA table_info(traffic_observations)").all().map((column) => column.name);
if (!columns.includes("raw_sha256")) {
  database.exec("ALTER TABLE traffic_observations ADD COLUMN raw_sha256 TEXT");
}
authUsers = loadAuthUsers();
const tomtomPoints = {
  astra: "45.6389657,25.6289757",
  giratoriu: "45.6342453,25.6338813",
  astraSud: "45.6303868,25.6382606",
  zizin: "45.6286550,25.6399188",
};
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".drawio": "application/xml; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}

function prometheusLabel(value) {
  return String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n");
}

function loadAuthUsers() {
  const configuredUsers = process.env.AUTH_USERS_JSON ? JSON.parse(process.env.AUTH_USERS_JSON) : {};
  for (const [username, user] of Object.entries(configuredUsers)) {
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(username)
      || !user || typeof user.passwordSha256 !== "string"
      || !/^[a-f0-9]{64}$/i.test(user.passwordSha256)
      || !["admin", "operator", "viewer"].includes(user.role)) {
      throw new Error("AUTH_USERS_JSON contains an invalid user");
    }
    database.prepare(`
      INSERT INTO auth_users (username, password_sha256, role) VALUES (?, ?, ?)
      ON CONFLICT(username) DO UPDATE SET password_sha256 = excluded.password_sha256, role = excluded.role
    `).run(username, user.passwordSha256.toLowerCase(), user.role);
  }
  const rows = database.prepare("SELECT username, password_sha256 AS passwordSha256, role FROM auth_users").all();
  return new Map(rows.map((user) => [user.username, user]));
}

function base64Url(value) {
  return Buffer.from(value).toString("base64url");
}

function createAccessToken(username, role) {
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64Url(JSON.stringify({
    sub: username,
    role,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 900,
  }));
  const unsigned = `${header}.${payload}`;
  const signature = createHmac("sha256", jwtSecret).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

function verifyAccessToken(request) {
  const authorization = request.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const unsigned = `${parts[0]}.${parts[1]}`;
  const expected = createHmac("sha256", jwtSecret).update(unsigned).digest();
  const received = Buffer.from(parts[2], "base64url");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!payload.sub || !payload.role || !Number.isInteger(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function recordAuthEvent(event, username, detail) {
  const safeUsername = username || "anonymous";
  const timestamp = new Date().toISOString();
  authAudit.push({ event, username: safeUsername, detail, timestamp });
  database.prepare(`
    INSERT INTO auth_audit (event, username, detail, created_at) VALUES (?, ?, ?, ?)
  `).run(event, safeUsername, detail, timestamp);
  if (authAudit.length > 100) authAudit.shift();
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 4096) reject(new Error("request body too large"));
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

function renderMetrics() {
  const lines = [
    "# HELP smartflow_process_uptime_seconds Process uptime in seconds.",
    "# TYPE smartflow_process_uptime_seconds gauge",
    `smartflow_process_uptime_seconds ${Number(process.hrtime.bigint() - startedAt) / 1e9}`,
    "# HELP smartflow_http_requests_total Total HTTP requests handled by route and status.",
    "# TYPE smartflow_http_requests_total counter",
  ];
  for (const [key, count] of requestCounts) {
    const [route, status] = key.split("|");
    lines.push(
      `smartflow_http_requests_total{route="${prometheusLabel(route)}",status="${status}"} ${count}`,
    );
  }
  lines.push(
    "# HELP smartflow_tomtom_collection_total TomTom collection attempts by result.",
    "# TYPE smartflow_tomtom_collection_total counter",
    `smartflow_tomtom_collection_total{result="success"} ${tomtomCollectionCounts.success}`,
    `smartflow_tomtom_collection_total{result="failure"} ${tomtomCollectionCounts.failure}`,
  );
  return `${lines.join("\n")}\n`;
}

function getFlowUrl(point) {
  const url = new URL("https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json");
  url.searchParams.set("key", tomtomKey);
  url.searchParams.set("point", point);
  url.searchParams.set("unit", "KMPH");
  return url;
}

async function fetchTomTomFlow(zone) {
  const point = tomtomPoints[zone];
  if (!point) {
    throw new Error("zona TomTom necunoscuta");
  }
  const tomtomResponse = await fetch(getFlowUrl(point));
  const payload = await tomtomResponse.json();
  if (!tomtomResponse.ok) {
    throw new Error(`TomTom a respins cererea (${tomtomResponse.status})`);
  }
  const flow = payload.flowSegmentData || payload;
  const numericFields = ["currentSpeed", "freeFlowSpeed", "currentTravelTime", "confidence"];
  if (!payload.flowSegmentData || numericFields.some((field) => !Number.isFinite(Number(flow[field])))) {
    throw new Error("raspuns TomTom invalid: lipsesc campuri numerice");
  }
  if (Number(flow.currentSpeed) < 0 || Number(flow.freeFlowSpeed) < 0 || Number(flow.currentTravelTime) < 0) {
    throw new Error("raspuns TomTom invalid: valori negative");
  }
  const observedAt = new Date().toISOString();
  const rawJson = JSON.stringify(payload);
  const rawSha256 = createHash("sha256").update(rawJson).digest("hex");
  database.prepare(`
    INSERT INTO traffic_observations
      (zone, observed_at, current_speed, free_flow_speed, travel_time_seconds, confidence, raw_json, raw_sha256)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    zone,
    observedAt,
    Number(flow.currentSpeed) || null,
    Number(flow.freeFlowSpeed) || null,
    Number(flow.currentTravelTime) || null,
    Number(flow.confidence) || null,
    rawJson,
    rawSha256,
  );
  return { provider: "tomtom", zone, point, receivedAt: observedAt, data: payload, source: "api" };
}

function getLatestObservation(zone) {
  return database.prepare(`
    SELECT zone, observed_at AS receivedAt, current_speed AS currentSpeed,
      free_flow_speed AS freeFlowSpeed, travel_time_seconds AS currentTravelTime,
      confidence, raw_sha256 AS rawSha256
    FROM traffic_observations
    WHERE zone = ?
    ORDER BY observed_at DESC
    LIMIT 1
  `).get(zone);
}

async function collectAllZones() {
  if (!tomtomKey) {
    return;
  }
  for (const zone of Object.keys(tomtomPoints)) {
    try {
      await fetchTomTomFlow(zone);
      tomtomCollectionCounts.success += 1;
      console.log(`tomtom collector: ${zone} salvat`);
    } catch (error) {
      tomtomCollectionCounts.failure += 1;
      console.error(`tomtom collector: ${zone} esuat: ${error.message}`);
    }
  }
}

const server = http.createServer(async (request, response) => {
  let requestPath = "/";
  response.on("finish", () => {
    const key = `${requestPath}|${response.statusCode}`;
    requestCounts.set(key, (requestCounts.get(key) || 0) + 1);
  });

  try {
    requestPath = decodeURIComponent((request.url || "/").split("?")[0]);
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("bad request");
    return;
  }

  const allowedMethod = requestPath === "/api/auth/login"
    ? request.method === "POST"
    : request.method === "GET" || request.method === "HEAD";
  if (!allowedMethod) {
    response.writeHead(405, {
      Allow: requestPath === "/api/auth/login" ? "POST" : "GET, HEAD",
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("method not allowed");
    return;
  }

  if (requestPath === "/healthz") {
    sendJson(response, 200, { status: "ok" });
    return;
  }

  if (requestPath === "/api/auth/login") {
    if (request.method !== "POST") {
      response.writeHead(405, { Allow: "POST", "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "method not allowed" }));
      return;
    }
    if (!authUsers.size) {
      sendJson(response, 503, { error: "autentificarea nu este configurata" });
      return;
    }
    let credentials;
    try {
      credentials = JSON.parse(await readRequestBody(request));
    } catch {
      sendJson(response, 400, { error: "body JSON invalid" });
      return;
    }
    const username = typeof credentials.username === "string" ? credentials.username : "";
    const password = typeof credentials.password === "string" ? credentials.password : "";
    const user = authUsers.get(username);
    const passwordDigest = createHash("sha256").update(password).digest("hex");
    const expectedPassword = typeof user?.passwordSha256 === "string" ? Buffer.from(user.passwordSha256) : Buffer.alloc(0);
    const receivedPassword = Buffer.from(passwordDigest);
    const passwordMatches = expectedPassword.length === receivedPassword.length
      && timingSafeEqual(receivedPassword, expectedPassword);
    if (!user || passwordMatches === false) {
      recordAuthEvent("login_failed", username, "credentials_rejected");
      sendJson(response, 401, { error: "credentiale invalide" });
      return;
    }
    const token = createAccessToken(username, user.role);
    recordAuthEvent("login_succeeded", username, "token_issued");
    sendJson(response, 200, { accessToken: token, tokenType: "Bearer", expiresIn: 900, role: user.role });
    return;
  }

  if (requestPath === "/api/auth/me") {
    const identity = verifyAccessToken(request);
    if (!identity) {
      recordAuthEvent("authorization_failed", "", "invalid_or_expired_token");
      sendJson(response, 401, { error: "autentificare necesara" });
      return;
    }
    sendJson(response, 200, { username: identity.sub, role: identity.role, expiresAt: identity.exp });
    return;
  }

  if (requestPath === "/api/c2/status") {
    const identity = verifyAccessToken(request);
    if (!identity || !["admin", "operator", "viewer"].includes(identity.role)) {
      recordAuthEvent("authorization_failed", identity?.sub, "c2_status_denied");
      sendJson(response, 403, { error: "acces interzis" });
      return;
    }
    sendJson(response, 200, {
      role: identity.role,
      services: { app: "healthy", mosquitto: "healthy", prometheus: "healthy" },
      auditEvents: database.prepare("SELECT COUNT(*) AS count FROM auth_audit").get().count,
    });
    return;
  }

  if (requestPath === "/metrics") {
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(renderMetrics());
    return;
  }

  if (requestPath === "/api/tomtom/status") {
    sendJson(response, 200, {
      provider: "tomtom",
      configured: Boolean(tomtomKey),
      storage: "sqlite",
      collectorIntervalSeconds: collectorIntervalMs / 1000,
    });
    return;
  }

  if (requestPath === "/api/tomtom/flow") {
    const query = new URL(request.url || "/", "http://127.0.0.1").searchParams;
    const zone = query.get("zone") || "astra";
    const point = tomtomPoints[zone];
    if (!point) {
      sendJson(response, 400, { error: "zona TomTom necunoscuta" });
      return;
    }
    const latest = getLatestObservation(zone);
    if (!latest) {
      sendJson(response, 503, {
        error: tomtomKey
          ? "nu exista date salvate; colectorul TomTom nu a obtinut inca un snapshot"
          : "TOMTOM_TRAFFIC_API_KEY nu este configurata pe server",
      });
      return;
    }
    sendJson(response, 200, {
      provider: "tomtom",
      zone,
      point,
      receivedAt: latest.receivedAt,
      source: "sqlite-cache",
      provenance: {
        provider: "tomtom",
        collectionMethod: "server-side HTTPS",
        rawSha256: latest.rawSha256,
      },
      data: { flowSegmentData: latest },
    });
    return;
  }

  if (requestPath === "/api/tomtom/history") {
    const query = new URL(request.url || "/", "http://127.0.0.1").searchParams;
    const zone = query.get("zone") || "astra";
    const days = Math.min(Math.max(Number(query.get("days") || 30), 1), 31);
    if (!tomtomPoints[zone]) {
      sendJson(response, 400, { error: "zona TomTom necunoscuta" });
      return;
    }
    const rows = database.prepare(`
      SELECT substr(observed_at, 1, 13) AS hour,
        ROUND(AVG(current_speed), 1) AS averageSpeed,
        ROUND(AVG(free_flow_speed), 1) AS averageFreeFlowSpeed,
        ROUND(AVG(travel_time_seconds), 1) AS averageTravelTime,
        COUNT(*) AS samples
      FROM traffic_observations
      WHERE zone = ? AND observed_at >= datetime('now', ?)
      GROUP BY substr(observed_at, 1, 13)
      ORDER BY hour ASC
    `).all(zone, `-${days} days`);
    sendJson(response, 200, { provider: "tomtom", zone, days, source: "sqlite", rows });
    return;
  }

  const relativePath = requestPath === "/" ? "index.html" : requestPath.slice(1);
  const filePath = path.resolve(root, relativePath);

  if (!filePath.startsWith(root + path.sep)) {
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("forbidden");
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("not found");
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": mimeTypes[extension] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    fs.createReadStream(filePath).pipe(response);
  });
});

server.listen(port, host, () => {
  console.log(`smartflow urban grid: http://${host}:${port}/`);
  if (tomtomKey) {
    collectAllZones();
    setInterval(collectAllZones, collectorIntervalMs);
  }
});
