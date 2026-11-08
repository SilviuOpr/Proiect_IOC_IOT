const fs = require("node:fs");
const { createTelemetryHmac, verifyTelemetryHmac } = require("./hmac");

const message = { device_id: "sensor-intersection-01", value: 42, unit: "ratio" };
const secret = fs.readFileSync("/run/certs/iot_hmac.secret", "utf8").trim();
message.hmac_sha256 = createTelemetryHmac(message, secret);
if (!verifyTelemetryHmac(message, secret)) process.exit(1);
message.value = 43;
if (verifyTelemetryHmac(message, secret)) process.exit(2);
console.log("PASS: invalid HMAC rejected");
