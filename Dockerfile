# Production image for TixCore: the API plus the website it serves.

# Stage 1: build the website. Its build tools (Vite, Tailwind…) stay in this stage only.
FROM node:24-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
RUN npm run build

# Stage 2: the server. Debian "slim" rather than Alpine: bcrypt ships ready-made binaries for it.
FROM node:24-slim

ENV NODE_ENV=production
WORKDIR /app

# Dependencies first: this layer is reused from cache until package*.json changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY --from=web /web/dist ./web/dist

# Run as the unprivileged "node" user, not root: a bug in the app can't take over the container.
RUN mkdir -p uploads && chown node:node uploads
USER node

EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

# Plain `node`, not `npm start`: node gets SIGTERM directly and can shut down gracefully.
CMD ["node", "src/server.js"]
