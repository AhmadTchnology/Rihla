# Build context: the `server/` folder (Coolify "Base Directory" / build context = server).
# This image contains the API + Fly4all scraper + migrations. No files outside server/ are needed.

FROM mcr.microsoft.com/playwright:v1.66.1-jammy AS build
WORKDIR /app
# Install deps (including dev deps for build) then compile.
COPY package.json ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
COPY migrations ./migrations
COPY scripts ./scripts
RUN npm run build

FROM mcr.microsoft.com/playwright:v1.66.1-jammy AS runner
ENV NODE_ENV=production
WORKDIR /app

# The Playwright image runs as root by default but includes a non-root `pwuser`.
# Playwright browsers are preinstalled system-wide in this image, so running as pwuser is safe.
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY --from=build --chown=pwuser:pwuser /app/dist ./dist
COPY --from=build --chown=pwuser:pwuser /app/migrations ./migrations
COPY --from=build --chown=pwuser:pwuser /app/scripts ./scripts

# Writable debug dir (also configurable via FLY4ALL_DEBUG_DIR, default /tmp/fly4all).
RUN mkdir -p /tmp/fly4all && chown -R pwuser:pwuser /tmp/fly4all /app

USER pwuser

# Coolify/containers inject PORT; the app listens on 0.0.0.0:$PORT.
ENV PORT=4697
EXPOSE 4697

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const p=process.env.PORT||4697; fetch('http://127.0.0.1:'+p+'/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

# Migrations are idempotent and also run at server startup; this keeps startup safe either way.
CMD ["sh","-c","node dist/index.js"]
