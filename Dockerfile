# syntax=docker/dockerfile:1
# TIMS production image: build with the full toolchain, run with only what the server needs.
# The base image is written out in each FROM line (not an ARG) so Dependabot can keep it current.

FROM node:26.14.0-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Install exactly what the lockfile says, running no install scripts. SQLite, sharp and Argon2 ship prebuilt binaries.
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM node:26.14.0-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:26.14.0-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    TIMS_DATA_DIR=/data \
    HOSTNAME=0.0.0.0 \
    PORT=3000
# The standalone output already contains the traced node_modules, including the native ones.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/scripts/reset-link.mjs ./scripts/reset-link.mjs
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
