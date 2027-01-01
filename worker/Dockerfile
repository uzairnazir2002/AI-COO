FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY backend/requirements.lock ./
RUN pip install --no-cache-dir -r requirements.lock

COPY backend /app
ENV PYTHONPATH=/app

RUN useradd --system --uid 10001 app
USER app

CMD ["celery", "-A", "app.jobs.celery_app.celery_app", "worker", "--loglevel=INFO"]
