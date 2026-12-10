FROM node:22-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/ ./
RUN npm ci && npm run build && rm -rf node_modules

FROM python:3.12-slim
WORKDIR /app
COPY . .
COPY --from=frontend /app/frontend/dist frontend/dist
RUN pip install --no-cache-dir -r backend/requirements.txt \
    && useradd --uid 10001 --create-home roadpatch \
    && mkdir /data \
    && chown roadpatch /data
RUN chmod -R a+rX /app
USER roadpatch
ENV ROADPATCH_DB=/data/roadpatch.sqlite PYTHONUNBUFFERED=1
EXPOSE 3000
CMD ["python","-m","uvicorn","backend.app:app","--host","0.0.0.0","--port","3000"]
