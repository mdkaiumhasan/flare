FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web
RUN npm ci --ignore-scripts
RUN npm run proto:gen && npm run build --workspace=@flare/proto --workspace=@flare/shared --workspace=@flare/ui-tokens --workspace=@flare/web

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV WEB_APP_PORT=3000
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/web ./apps/web
EXPOSE 3000
CMD ["node", "apps/web/dist/server.js"]
