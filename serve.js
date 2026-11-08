const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createHash } = require("node:crypto");

const root = path.resolve(__dirname);
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
const tomtomKey = process.env.TOMTOM_TRAFFIC_API_KEY || process.env.TOMTOM_API_KEY || "";
const collectorIntervalMs = Math.max(Number(process.env.TOMTOM_COLLECTOR_INTERVAL_MS || 300000), 30000);
const dataDirectory = path.join(root, "data");
const startedAt = process.hrtime.bigint();
const requestCounts = new Map();
const tomtomCollectionCounts = { success: 0, failure: 0 };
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
`);
const columns = database.prepare("PRAGMA table_info(traffic_observations)").all().map((column) => column.name);
if (!columns.includes("raw_sha256")) {
  database.exec("ALTER TABLE traffic_observations ADD COLUMN raw_sha256 TEXT");
}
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

const server = http.createServer((request, response) => {
  let requestPath = "/";
  response.on("finish", () => {
    const key = `${requestPath}|${response.statusCode}`;
    requestCounts.set(key, (requestCounts.get(key) || 0) + 1);
  });

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
    response.end("method not allowed");
    return;
  }

  try {
    requestPath = decodeURIComponent((request.url || "/").split("?")[0]);
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("bad request");
    return;
  }

  if (requestPath === "/healthz") {
    sendJson(response, 200, { status: "ok" });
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
