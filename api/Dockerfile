# Build stage
FROM node:18-alpine AS builder

WORKDIR /app

COPY package*.json ./

RUN npm install

COPY . .

RUN npm run build

# Production stage
FROM node:18-alpine

# Without this the API runs in development mode (stack traces in responses, cookies without Secure)
ENV NODE_ENV=production

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

# For plugins that create stores at runtime
COPY db ./db

EXPOSE 3001

CMD ["npm", "start"]
