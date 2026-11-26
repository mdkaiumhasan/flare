FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY services/core-api ./services/core-api
RUN npm ci --ignore-scripts
RUN npm run proto:gen && npm run build --workspace=@flare/proto --workspace=@flare/shared --workspace=@flare/ui-tokens --workspace=@flare/core-api

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV CORE_API_PORT=4000
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services/core-api ./services/core-api
EXPOSE 4000
CMD ["node", "services/core-api/dist/main.js"]
