# Build stage: better-sqlite3 has no prebuilt binary for arm64 on node:20-slim,
# so native compilation needs Python and a C++ toolchain.
FROM node:20-slim AS build

WORKDIR /app

COPY package*.json ./

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && npm ci --omit=dev \
    && apt-get purge -y python3 make g++ \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

COPY . .

# Runtime stage: slim image without build tools
FROM node:20-slim

WORKDIR /app

COPY --from=build /app /app

EXPOSE 3000

ENV NODE_ENV=production
ENV PORT=3000

# Single volume for the DB and all uploads (gallery, tracks, covers, blog)
VOLUME ["/app/data"]

CMD ["node", "server.js"]
