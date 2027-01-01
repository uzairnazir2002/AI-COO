FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# NEXT_PUBLIC_* values are baked into the browser bundle, so they must be known at build time.
ARG NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
ARG NEXT_PUBLIC_API_URL=http://localhost:8000
ARG NEXT_PUBLIC_AUTH_MODE=bearer
ARG NEXT_PUBLIC_MINIO_PUBLIC_BASE_URL=http://localhost:9000
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
RUN npm run build
USER node
CMD ["npm", "run", "start"]
