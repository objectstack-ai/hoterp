# Container build for this ObjectStack app.
#
#   docker build -t hoterp .
#   docker run -p 8080:8080 \
#     -e OS_DATABASE_URL="postgres://user:pass@db-host:5432/myapp" \
#     -e OS_AUTH_SECRET -e OS_SECRET_KEY \
#     hoterp
#
# Or run the full app + Postgres stack: see docker-compose.yml.
# Docs: https://objectstack.ai/docs/deployment/self-hosting

# ── Build stage: compile TypeScript metadata to the artifact ─────────
FROM node:22-slim AS build
WORKDIR /app
# Installs from the lockfile this project carries, so commit it: scaffolding
# writes pnpm-lock.yaml when it installs with pnpm, package-lock.json with npm.
# pnpm runs through Corepack at the major .github/workflows/ci.yml pins; keep
# the two in step (unpinned, Corepack takes the registry's newest major).
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml* package-lock.json* ./
RUN if [ -f pnpm-lock.yaml ]; then corepack pnpm@10 install --frozen-lockfile; \
    elif [ -f package-lock.json ]; then npm ci; \
    else echo "No lockfile: run pnpm install or npm install, then commit it." >&2; exit 1; fi
COPY . .
# The build checks our functions against the types of our objects, which git does not keep.
RUN npx os generate types && npx os build   # → dist/objectstack.json

# ── Runtime: the official ObjectStack runtime image ──────────────────
# Ships Node + @objectstack/cli with `os start`, a non-root user, the
# /api/v1/health HEALTHCHECK, and OS_ARTIFACT_PATH/OS_PORT preset (port 8080)
# — see the self-hosting guide linked above.
#
# Pinned to the @objectstack/* version in package.json: move both together. ⚠ A `next` version of the platform serves development
# only and has no image, so while package.json names one, this build stops here. It works again with the next official version.
FROM ghcr.io/objectstack-ai/objectstack:0.0.0-next-20261226081131
# Not development, where an empty database is filled with the demo company.
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/dist/objectstack.json /srv/app/objectstack.json
# Uploaded files. The volume of docker-compose.yml takes its owner from this directory: without it only root could write there.
RUN mkdir -p /srv/app/.objectstack/data/uploads

# OS_DATABASE_URL, OS_AUTH_SECRET, and OS_SECRET_KEY are injected at runtime —
# never bake them into the image.
