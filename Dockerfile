FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY --chown=node:node package.json serve.js ./
COPY --chown=node:node index.html observabilitate.html test.html tomtom.html ./
COPY --chown=node:node arhitectura_smartflow.drawio arhitectura_smartflow.svg ./
COPY --chown=node:node arhitectura_smartflow_finala.drawio arhitectura_smartflow_finala.svg ./
COPY --chown=node:node Proiect_HLD.md Proiect_descriere.md README.md ./

RUN mkdir -p /app/data && chown node:node /app/data

USER node
EXPOSE 4173
CMD ["node", "serve.js"]
