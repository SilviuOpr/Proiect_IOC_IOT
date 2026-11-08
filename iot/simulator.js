const fs = require("node:fs");
const http = require("node:http");
const { randomUUID } = require("node:crypto");
const { createMqttClient } = require("./mqtt-client");
const { createTelemetryHmac } = require("./hmac");

const certDirectory = process.env.CERT_DIRECTORY || "/run/certs";
const secret = fs.readFileSync(process.env.HMAC_SECRET_FILE || "/run/secrets/iot_hmac", "utf8").trim();
if (!secret) throw new Error("HMAC secret is empty");
const metricsPort = Number(process.env.METRICS_PORT || 4180);
const metrics = {
  publishes: 0,
  publishErrors: 0,
  lastPublishTimestamp: 0,
  connected: 0,
};

const client = createMqttClient({
  host: process.env.MQTT_HOST || "mosquitto",
  port: Number(process.env.MQTT_PORT || 8883),
  clientId: "sensor-intersection-01",
  ca: fs.readFileSync(`${certDirectory}/ca.crt`),
  cert: fs.readFileSync(`${certDirectory}/sensor-intersection-01.crt`),
  key: fs.readFileSync(`${certDirectory}/sensor-intersection-01.key`),
});

function publishTelemetry() {
  const message = {
    device_id: "sensor-intersection-01",
    message_id: randomUUID(),
    timestamp: new Date().toISOString(),
    sequence: Math.floor(Date.now() / 1000),
    sensor_type: "road_occupancy",
    value: 0.42,
    unit: "ratio",
    calibration_id: "cal-2026-01",
  };
  const signature = createTelemetryHmac(message, secret);
  try {
    client.publish(
      "smartflow/telemetry/sensor-intersection-01",
      JSON.stringify({ ...message, hmac_sha256: signature }),
    );
    metrics.publishes += 1;
    metrics.lastPublishTimestamp = Date.now();
    console.log(`iot simulator: telemetry ${message.message_id}`);
  } catch (error) {
    metrics.publishErrors += 1;
    console.error(`iot simulator: publish failed: ${error.message}`);
  }
}

function renderMetrics() {
  return [
    "# HELP smartflow_mqtt_telemetry_published_total Signed telemetry messages published by the simulator.",
    "# TYPE smartflow_mqtt_telemetry_published_total counter",
    `smartflow_mqtt_telemetry_published_total{device_id="sensor-intersection-01"} ${metrics.publishes}`,
    "# HELP smartflow_mqtt_publish_errors_total Telemetry publish attempts rejected locally.",
    "# TYPE smartflow_mqtt_publish_errors_total counter",
    `smartflow_mqtt_publish_errors_total{device_id="sensor-intersection-01"} ${metrics.publishErrors}`,
    "# HELP smartflow_mqtt_connection_up Whether the simulator has an active MQTT connection.",
    "# TYPE smartflow_mqtt_connection_up gauge",
    `smartflow_mqtt_connection_up{client_id="sensor-intersection-01"} ${metrics.connected}`,
    "# HELP smartflow_mqtt_last_telemetry_timestamp_seconds Unix timestamp of the last published telemetry.",
    "# TYPE smartflow_mqtt_last_telemetry_timestamp_seconds gauge",
    `smartflow_mqtt_last_telemetry_timestamp_seconds{device_id="sensor-intersection-01"} ${metrics.lastPublishTimestamp / 1000}`,
    "",
  ].join("\n");
}

http.createServer((request, response) => {
  if (request.url !== "/metrics") {
    response.writeHead(404);
    response.end("not found");
    return;
  }
  response.writeHead(200, {
    "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(renderMetrics());
}).listen(metricsPort, "0.0.0.0");

const timer = setInterval(() => {
  metrics.connected = client.isConnected() ? 1 : 0;
  if (client.isConnected()) publishTelemetry();
}, 10000);
client.socket.on("error", (error) => console.error(`iot simulator: ${error.message}`));
client.socket.on("close", () => {
  metrics.connected = 0;
  clearInterval(timer);
});
