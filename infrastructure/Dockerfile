FROM node:24.22.1-alpine AS deps
# better-sqlite3 13 ships Node-API prebuilds including linuxmusl-x64, so this is
# a fallback rather than the normal path — but a version bump that drops the
# musl prebuild would otherwise fail the build with a cryptic node-gyp error.
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY web/package.json ./web/
COPY cli/package.json ./cli/
RUN npm ci -w @satchel/server --include-workspace-root

FROM deps AS builder
COPY shared ./shared
COPY server ./server
RUN npx tsc -b server

FROM node:24.22.1-alpine AS proddeps
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY web/package.json ./web/
COPY cli/package.json ./cli/
RUN npm ci --omit=dev -w @satchel/server --include-workspace-root
# Drop native build intermediates and the prebuilds for operating systems this
# image can never be.
#
# Deliberately a BLACKLIST of foreign platforms rather than a whitelist of the
# ones to keep: better-sqlite3 ships prebuilds as FILES
# (`prebuilds/linuxmusl-x64.node`), not directories, and a whitelist written
# against bare names silently deletes all of them, leaving an image that builds
# clean and crash-loops on a missing better_sqlite3.node.
RUN cd node_modules \
 && find . -name '*.o' -delete \
 && find . -type d -name obj.target -prune -exec rm -rf {} + \
 && rm -rf better-sqlite3/deps better-sqlite3/src \
 && find . -type d -name prebuilds -exec sh -c \
      'rm -f "$1"/darwin-*.node "$1"/win32-*.node "$1"/android-*.node' _ {} \;

FROM node:24.22.1-alpine AS prod
LABEL org.opencontainers.image.title="Satchel" \
      org.opencontainers.image.description="Satchel API: messages and the Ideas inbox"
WORKDIR /app
COPY --from=proddeps /app/node_modules ./node_modules
COPY package.json ./
COPY shared/package.json ./shared/
COPY --from=builder /app/shared/dist ./shared/dist
COPY server/package.json ./server/
COPY --from=builder /app/server/dist ./server/dist
COPY server/vendor ./server/vendor
RUN find ./server/dist ./shared/dist \( -name '*.test.js' -o -name '*.test.js.map' -o -name '*.test.d.ts' \) -delete
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8795 \
    DATA_DIR=/data
VOLUME /data
EXPOSE 8795
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" || exit 1
CMD ["node", "server/dist/server.js"]
