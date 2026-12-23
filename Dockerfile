# Same pinned Node.js base as Yuvomi v2.100.0. No frontend or build dependencies
# are installed in the sidecar runtime image.
FROM node:24-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node src/server ./src/server
COPY --chown=node:node src/shared ./src/shared
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
USER node
EXPOSE 8080
CMD ["node", "src/server/index.js"]
