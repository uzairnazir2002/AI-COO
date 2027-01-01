FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# Exact, tested versions. Regenerate with `make lock` after editing pyproject.toml.
COPY requirements.lock ./
RUN pip install --no-cache-dir -r requirements.lock

COPY . .
ENV PYTHONPATH=/app

RUN useradd --system --uid 10001 app
USER app

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
