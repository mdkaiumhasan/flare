FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/command-center ./apps/command-center
RUN npm ci --ignore-scripts
RUN npm run proto:gen && npm run build --workspace=@flare/proto --workspace=@flare/shared --workspace=@flare/ui-tokens --workspace=@flare/command-center

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV OVERWATCH_PORT=3001
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/command-center ./apps/command-center
EXPOSE 3001
CMD ["node", "apps/command-center/dist/server.js"]
