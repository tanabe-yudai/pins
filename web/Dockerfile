# Build stage
FROM node:18-alpine AS builder

WORKDIR /app

# Receive build arguments
ARG VITE_GOOGLE_MAPS_API_KEY
ARG VITE_API_KEY
ARG VITE_SITE_TITLE
ARG VITE_SITE_TITLE_ICON

# Set as environment variables for Vite build
ENV VITE_GOOGLE_MAPS_API_KEY=${VITE_GOOGLE_MAPS_API_KEY}
ENV VITE_API_KEY=${VITE_API_KEY}
ENV VITE_SITE_TITLE=${VITE_SITE_TITLE}
ENV VITE_SITE_TITLE_ICON=${VITE_SITE_TITLE_ICON}

COPY package*.json ./

RUN npm install

COPY . .

RUN npm run build

# Production stage - serve with nginx
FROM nginx:alpine

# Copy nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy built assets
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
