# Stage 1: Install all dependencies (including development dependencies)
FROM node:22-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

# Copy dependency definition files to cache the installation layer
COPY package.json package-lock.json ./
RUN npm ci

# Stage 2: Build the NestJS application
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Compile TS code to JS (generates the /dist folder)
RUN npm run build

# Stage 3: Install production-only dependencies
FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
# --omit=dev ensures devDependencies are skipped, reducing image size
RUN npm ci --omit=dev

# Stage 4: Production runner
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

# Copy only production dependencies and compiled files
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/package.json ./package.json

# The app writes the generated OpenAPI document to its working directory on startup.
RUN chown node:node /app

# Use the pre-existing non-root 'node' user provided by node-alpine for security
USER node

EXPOSE 3000

ENV PORT=3000

# Run database seed first, then start the main NestJS application
CMD ["sh", "-c", "node dist/config/seed.js && node dist/main.js"]
