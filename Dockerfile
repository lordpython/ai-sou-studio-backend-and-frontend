FROM node:20-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY server/package.json server/
COPY shared/package.json shared/

RUN pnpm install --frozen-lockfile --filter @studio/server... --filter @studio/shared...

COPY shared shared
COPY server server

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

WORKDIR /app/server
CMD ["pnpm", "start"]
