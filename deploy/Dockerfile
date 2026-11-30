FROM node:24-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node server/ ./server/
COPY --chown=node:node web/ ./web/
RUN install -d -m 0700 -o node -g node /app/data /app/.secrets

USER node
EXPOSE 4180
CMD ["node", "server/index.js"]
