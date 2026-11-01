const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname);
const port = Number(process.env.PORT || 4173);
const tomtomKey = process.env.TOMTOM_TRAFFIC_API_KEY || process.env.TOMTOM_API_KEY || "";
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

const server = http.createServer((request, response) => {
  const requestPath = decodeURIComponent((request.url || "/").split("?")[0]);

  if (requestPath === "/api/tomtom/status") {
    response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ provider: "tomtom", configured: Boolean(tomtomKey) }));
    return;
  }

  if (requestPath === "/api/tomtom/flow") {
    const query = new URL(request.url || "/", "http://127.0.0.1").searchParams;
    const zone = query.get("zone") || "astra";
    const point = tomtomPoints[zone];
    if (!point) {
      response.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "zona TomTom necunoscuta" }));
      return;
    }
    if (!tomtomKey) {
      response.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "TOMTOM_TRAFFIC_API_KEY nu este configurata pe server" }));
      return;
    }

    const tomtomUrl = new URL("https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json");
    tomtomUrl.searchParams.set("key", tomtomKey);
    tomtomUrl.searchParams.set("point", point);
    tomtomUrl.searchParams.set("unit", "KMPH");
    fetch(tomtomUrl).then(async (tomtomResponse) => {
      const payload = await tomtomResponse.json();
      if (!tomtomResponse.ok) {
        response.writeHead(tomtomResponse.status, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ error: "TomTom a respins cererea", details: payload }));
        return;
      }
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ provider: "tomtom", zone, point, receivedAt: new Date().toISOString(), data: payload }));
    }).catch(() => {
      response.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "serviciul TomTom nu a raspuns" }));
    });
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
    });
    fs.createReadStream(filePath).pipe(response);
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`smartflow urban grid: http://127.0.0.1:${port}/`);
});
