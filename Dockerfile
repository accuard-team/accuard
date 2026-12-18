# syntax=docker/dockerfile:1
# The Accuard web app (apps/web) as one container: the Next.js server plus anvil, which runs the
# private fork for transaction simulation. Build from the repository root:
#   docker build --platform linux/amd64 -t accuard-web .
#   docker run --rm -p 8080:8080 accuard-web

# anvil comes from Foundry's own release image, at the version CI tests against.
FROM ghcr.io/foundry-rs/foundry:v1.8.3 AS foundry

FROM node:24-bookworm-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter @accuard/web...
RUN NEXT_OUTPUT=standalone pnpm --filter @accuard/web build

FROM node:24-bookworm-slim
# anvil fetches chain state over https: it needs the CA roots.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=foundry /usr/local/bin/anvil /usr/local/bin/anvil
ENV NODE_ENV=production \
  NEXT_TELEMETRY_DISABLED=1 \
  PORT=8080 \
  HOSTNAME=0.0.0.0 \
  ANVIL_PATH=/usr/local/bin/anvil \
  ACCUARD_WEB_SIMULATION=1 \
  ACCUARD_WEB_SITE_URL=https://accuard.sh/
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:8080/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
