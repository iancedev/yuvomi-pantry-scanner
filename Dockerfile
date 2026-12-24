# Identical pinned Node.js base as Yuvomi v2.100.0.
FROM node:24-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS module-build
WORKDIR /build
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY LICENSE ./
COPY module ./module
COPY scripts/build-module.mjs ./scripts/build-module.mjs
COPY src/client ./src/client
COPY src/shared ./src/shared
RUN npm run build

FROM node:24-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node src/server ./src/server
COPY --chown=node:node src/shared ./src/shared
COPY --from=module-build --chown=node:node /build/dist/pantry-scanner /opt/pantry-scanner/module
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
USER node
EXPOSE 8080
CMD ["node", "src/server/index.js"]
