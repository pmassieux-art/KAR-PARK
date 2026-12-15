FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --chown=node:node server.mjs pool-server.mjs antai-server.mjs import-oovoom.mjs ./
COPY --chown=node:node public ./public
RUN mkdir /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=4317 FLEET_DATA_DIR=/data
USER node
VOLUME ["/data"]
EXPOSE 4317
CMD ["node", "server.mjs"]
