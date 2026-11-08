const fs = require("node:fs");
const { randomUUID } = require("node:crypto");
const { createMqttClient } = require("./mqtt-client");
const { createTelemetryHmac } = require("./hmac");

const certDirectory = process.env.CERT_DIRECTORY || "/run/certs";
const secret = fs.readFileSync(process.env.HMAC_SECRET_FILE || "/run/secrets/iot_hmac", "utf8").trim();
if (!secret) throw new Error("HMAC secret is empty");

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
  client.publish(
    "smartflow/telemetry/sensor-intersection-01",
    JSON.stringify({ ...message, hmac_sha256: signature }),
  );
  console.log(`iot simulator: telemetry ${message.message_id}`);
}

const timer = setInterval(() => {
  if (client.isConnected()) publishTelemetry();
}, 10000);
client.socket.on("error", (error) => console.error(`iot simulator: ${error.message}`));
client.socket.on("close", () => clearInterval(timer));
