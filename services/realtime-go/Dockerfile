FROM golang:1.24-alpine AS builder
WORKDIR /src
COPY services/realtime-go ./services/realtime-go
WORKDIR /src/services/realtime-go
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/realtime-gateway ./cmd/realtime-gateway

FROM alpine:3.21 AS runner
RUN adduser -D -u 10001 flare
USER flare
WORKDIR /app
ENV REALTIME_GO_PORT=4100
COPY --from=builder /out/realtime-gateway /app/realtime-gateway
EXPOSE 4100
ENTRYPOINT ["/app/realtime-gateway"]
