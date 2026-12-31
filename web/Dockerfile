# syntax=docker/dockerfile:1
# Build stage
FROM node:18-alpine AS builder

WORKDIR /app

COPY package*.json ./

RUN npm install

COPY . .

# Build with secrets mounted (not persisted in image layers or history)
# Usage: docker build --secret id=VITE_GOOGLE_MAPS_API_KEY,env=VITE_GOOGLE_MAPS_API_KEY ...
RUN --mount=type=secret,id=VITE_API_KEY \
    --mount=type=secret,id=VITE_GOOGLE_MAPS_API_KEY \
    --mount=type=secret,id=VITE_SITE_TITLE \
    --mount=type=secret,id=VITE_SITE_TITLE_ICON \
    VITE_API_KEY=$(cat /run/secrets/VITE_API_KEY 2>/dev/null || echo "") \
    VITE_GOOGLE_MAPS_API_KEY=$(cat /run/secrets/VITE_GOOGLE_MAPS_API_KEY 2>/dev/null || echo "") \
    VITE_SITE_TITLE=$(cat /run/secrets/VITE_SITE_TITLE 2>/dev/null || echo "Pin-Deli") \
    VITE_SITE_TITLE_ICON=$(cat /run/secrets/VITE_SITE_TITLE_ICON 2>/dev/null || echo "📍") \
    npm run build

# Production stage - serve with nginx
FROM nginx:alpine

# Settings for a prebuilt image: the API's host:port, a Google Maps API key for when
# none was given at build time, and the URL paths of plugins (see src/lib/plugin.ts)
ENV API_UPSTREAM=api:3001 \
    GOOGLE_MAPS_API_KEY="" \
    PLUGIN_SCRIPT="" \
    NGINX_ENVSUBST_FILTER="^(API_UPSTREAM|GOOGLE_MAPS_API_KEY|PLUGIN_SCRIPT)$"

# The nginx image fills in the variables above at startup
COPY nginx.conf /etc/nginx/templates/default.conf.template

# Copy built assets
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
