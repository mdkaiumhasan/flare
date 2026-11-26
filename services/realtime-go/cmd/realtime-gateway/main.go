package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/config"
	"github.com/mdkaiumhasan/flare/services/realtime-go/internal/gateway"
)

func main() {
	cfg := config.LoadFromEnv()
	gw, err := gateway.NewRealtimeGateway(cfg)
	if err != nil {
		log.Fatalf("[FLARE-REALTIME-GO] fatal initialization error: %v", err)
	}

	bgCtx, stopBg := context.WithCancel(context.Background())
	defer stopBg()
	gw.StartBackgroundLoops(bgCtx)

	srv := &http.Server{
		Addr:              fmt.Sprintf("0.0.0.0:%d", cfg.Port),
		Handler:           gw,
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    16384,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Printf("[FLARE-REALTIME-GO] Gateway listening on :%d", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			errCh <- err
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)

	select {
	case sig := <-sigCh:
		log.Printf("[FLARE-REALTIME-GO] Received %v, draining WebSocket & HTTP connections...", sig)
	case err := <-errCh:
		log.Fatalf("[FLARE-REALTIME-GO] Server error: %v", err)
	}

	stopBg()
	gw.Hub.CloseAll()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}
