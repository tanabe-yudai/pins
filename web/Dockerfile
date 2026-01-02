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

# Copy nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy built assets
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
