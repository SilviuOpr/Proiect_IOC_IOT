FROM node:22-bookworm-slim

WORKDIR /app
COPY --chown=node:node simulator.js mqtt-client.js hmac.js hmac-test.js ./
USER node
CMD ["node", "simulator.js"]
