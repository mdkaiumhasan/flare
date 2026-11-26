FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY services/ai-worker ./services/ai-worker
RUN npm ci --ignore-scripts
RUN npm run proto:gen && npm run build --workspace=@flare/proto --workspace=@flare/shared --workspace=@flare/ui-tokens --workspace=@flare/ai-worker

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV AI_WORKER_PORT=4200
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services/ai-worker ./services/ai-worker
EXPOSE 4200
CMD ["node", "services/ai-worker/dist/main.js"]
