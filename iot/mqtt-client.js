const tls = require("node:tls");

function encodeRemainingLength(value) {
  const bytes = [];
  do {
    let encoded = value % 128;
    value = Math.floor(value / 128);
    if (value > 0) encoded |= 128;
    bytes.push(encoded);
  } while (value > 0);
  return Buffer.from(bytes);
}

function encodeString(value) {
  const data = Buffer.from(value, "utf8");
  const result = Buffer.alloc(2 + data.length);
  result.writeUInt16BE(data.length, 0);
  data.copy(result, 2);
  return result;
}

function packet(type, payload) {
  return Buffer.concat([Buffer.from([type]), encodeRemainingLength(payload.length), payload]);
}

function connectPacket(clientId) {
  return packet(0x10, Buffer.concat([
    encodeString("MQTT"),
    Buffer.from([0x04, 0x02, 0x00, 0x3c]),
    encodeString(clientId),
  ]));
}

function publishPacket(topic, payload) {
  return packet(0x30, Buffer.concat([encodeString(topic), Buffer.from(payload)]));
}

function subscribePacket(topic) {
  return packet(0x82, Buffer.concat([
    Buffer.from([0x00, 0x01]),
    encodeString(topic),
    Buffer.from([0x00]),
  ]));
}

function createMqttClient({ host, port, clientId, cert, key, ca }) {
  let buffer = Buffer.alloc(0);
  let connected = false;
  const packets = [];
  const socket = tls.connect({
    host,
    port,
    cert,
    key,
    ca,
    rejectUnauthorized: true,
    servername: host,
  });

  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      let multiplier = 1;
      let remaining = 0;
      let index = 1;
      let encoded;
      do {
        if (index >= buffer.length) return;
        encoded = buffer[index++];
        remaining += (encoded & 127) * multiplier;
        multiplier *= 128;
      } while ((encoded & 128) !== 0);
      if (buffer.length < index + remaining) return;
      packets.push(buffer.subarray(0, index + remaining));
      buffer = buffer.subarray(index + remaining);
      const current = packets.shift();
      if (current[0] >> 4 === 2 && current[2] === 0) {
        connected = true;
      }
    }
  });

  socket.once("secureConnect", () => socket.write(connectPacket(clientId)));

  return {
    socket,
    isConnected: () => connected,
    publish: (topic, payload) => {
      if (!connected) throw new Error("broker connection is not ready");
      socket.write(publishPacket(topic, payload));
    },
    subscribe: (topic) => {
      if (!connected) throw new Error("broker connection is not ready");
      socket.write(subscribePacket(topic));
    },
  };
}

module.exports = { createMqttClient };
