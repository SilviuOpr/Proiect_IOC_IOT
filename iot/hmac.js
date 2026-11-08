const { createHmac, timingSafeEqual } = require("node:crypto");

function canonicalTelemetry(message) {
  const { hmac_sha256: ignored, ...unsigned } = message;
  return JSON.stringify(unsigned);
}

function createTelemetryHmac(message, secret) {
  return createHmac("sha256", secret).update(canonicalTelemetry(message)).digest("hex");
}

function verifyTelemetryHmac(message, secret) {
  if (typeof message?.hmac_sha256 !== "string" || !/^[a-f0-9]{64}$/.test(message.hmac_sha256)) {
    return false;
  }
  const expected = Buffer.from(createTelemetryHmac(message, secret), "hex");
  const supplied = Buffer.from(message.hmac_sha256, "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

module.exports = { createTelemetryHmac, verifyTelemetryHmac };
