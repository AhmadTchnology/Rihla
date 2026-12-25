# Rihla API for Coolify. Build context = this folder (set "Base Directory" to /server in Coolify).
# The Fly4all fare search talks to an HTTP API, so no browser is needed: a slim Node image is enough.

# --- install all deps and compile TypeScript ---
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY migrations ./migrations
RUN npm run build

# --- production dependencies only ---
FROM node:22-bookworm-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# --- runtime ---
FROM node:22-bookworm-slim AS runner
ENV NODE_ENV=production \
    PORT=4697 \
    FLY4ALL_DEBUG_DIR=/tmp/fly4all
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
EXPOSE 4697
# Liveness only (no database dependency) so a database blip does not restart the container.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4697)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
