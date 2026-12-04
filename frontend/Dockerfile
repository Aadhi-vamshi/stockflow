# --- Build stage ------------------------------------------------------------
FROM node:22-alpine AS build

WORKDIR /app

# VITE_API_URL is optional: the default build talks to the same-origin /api
# proxy configured in nginx.conf.
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# --- Runtime stage ----------------------------------------------------------
FROM nginx:1.27-alpine

ENV BACKEND_URL=http://backend:8000
# The hosting platform may inject PORT; default to 80 for Docker Compose.
ENV PORT=80

COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

# Checks the proxied readiness endpoint so a broken BACKEND_URL is detected,
# and expands PORT for non-default container ports.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health/ready" >/dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
