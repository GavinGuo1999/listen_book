FROM python:3.12-alpine

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/backend

RUN apk add --no-cache postgresql-client

WORKDIR /app
COPY backend /app/backend
COPY scripts /app/scripts
RUN --mount=type=cache,target=/root/.cache/pip python -m pip install /app/backend

WORKDIR /app/backend
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
