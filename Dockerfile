# --- build the Quasar SPA ---
FROM node:22-alpine AS frontend
WORKDIR /fe
# lockfile + npm ci: reproducible installs (a lockfile-less `npm install` re-resolves
# every build and now trips an npm resolver bug — see docs/graph_layout_design.md)
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# --- backend + serve static ---
FROM python:3.13-slim AS backend
# pinned: a moving uv:latest made builds non-reproducible
COPY --from=ghcr.io/astral-sh/uv:0.11.28 /uv /uvx /bin/
WORKDIR /app

# set by CI (release.yml) from the git tag / commit
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="insteon-ui" \
      org.opencontainers.image.description="Self-hosted web app to see, fix and manage the links and scenes of an Insteon network through its hub" \
      org.opencontainers.image.source="https://github.com/bartei/insteon-ui" \
      org.opencontainers.image.url="https://github.com/bartei/insteon-ui" \
      org.opencontainers.image.licenses="GPL-3.0-or-later" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"

# install deps first (cached layer)
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --no-dev --frozen

# app code + built frontend
COPY backend/ ./
COPY --from=frontend /fe/dist ./static

ENV INSTEON_UI_STATIC=/app/static \
    INSTEON_UI_CONFIG=/config/config.yaml \
    INSTEON_UI_HOST=0.0.0.0 \
    INSTEON_UI_PORT=8000
EXPOSE 8000
CMD ["uv", "run", "--no-dev", "python", "-m", "insteon_ui.server"]
