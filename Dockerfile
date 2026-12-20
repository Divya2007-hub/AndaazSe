FROM node:24-bookworm-slim AS build
WORKDIR /build
ENV NEXT_TELEMETRY_DISABLED=1
COPY frontend/package*.json frontend/
COPY backend/streaming/package*.json worker/
RUN npm --prefix frontend ci && npm --prefix worker ci --omit=dev
COPY frontend/ frontend/
RUN npm --prefix frontend run build

FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHON_DOTENV_DISABLED=1 \
    ANDAAZ_ENV=production ANDAAZ_DB=/data/andaaz.sqlite ANDAAZ_PROVIDER=gemini \
    AWS_REGION=us-east-1
WORKDIR /srv
COPY backend/requirements.txt .
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 ca-certificates && \
    python -m pip install --no-cache-dir -r requirements.txt && \
    useradd --uid 10001 --create-home cook && install -d -o cook -m 700 /data
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /build/frontend/out frontend/dist/
COPY --from=build /build/worker/node_modules backend/streaming/node_modules/
COPY backend/streaming/transcribe.mjs backend/streaming/
COPY backend/app backend/app/
COPY backend/data/references.json backend/data/food-photos.db backend/data/
USER cook
RUN node --version && python -m pip check
VOLUME ["/data"]
EXPOSE 8001
HEALTHCHECK --interval=30s --timeout=4s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/api/health',timeout=3)"
CMD ["python","-m","uvicorn","backend.app.production:app","--host","0.0.0.0","--port","8001","--workers","1","--ws-max-size","8192","--no-access-log","--limit-concurrency","128"]
