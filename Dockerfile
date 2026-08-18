FROM node:24-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

FROM node:24-alpine AS runtime

WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

USER node
EXPOSE 3000

ENV MCP_TRANSPORT=http
# Listening on 0.0.0.0 is required for the exposed port to be reachable.
# Only use this image with MCP_AUTH_TOKEN set and behind a TLS-terminating reverse proxy.
ENV HOST=0.0.0.0
ENV NODE_ENV=production

CMD ["node", "dist/index.js"]
