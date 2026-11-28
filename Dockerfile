# =============================================================================
# FLARE Sovereign Web & API Container (Hugging Face Spaces & Cloud Edition)
# Non-root user (UID 1000) compatible, Port 7860 exposed for Hugging Face Spaces
# =============================================================================

FROM node:20-alpine AS builder

WORKDIR /app

# Copy root monorepo manifests
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web

# Install monorepo dependencies
RUN npm ci --ignore-scripts

# Generate protobuf contracts and compile TypeScript
RUN node packages/proto/scripts/generate-contracts.mjs && \
    npm run build --workspace=@flare/proto --workspace=@flare/shared --workspace=@flare/ui-tokens --workspace=@flare/web

# Production runtime stage
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=7860
ENV WEB_APP_PORT=7860

# Copy node_modules and built targets
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/web ./apps/web

# Hugging Face Spaces runs as user 1000 (user)
RUN chown -R 1000:1000 /app
USER 1000

EXPOSE 7860

CMD ["node", "apps/web/dist/server.js"]
