# --- build the Quasar SPA ---
FROM node:22-alpine AS frontend
WORKDIR /fe
COPY frontend/package.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# --- backend + serve static ---
FROM python:3.13-slim AS backend
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/
WORKDIR /app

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
