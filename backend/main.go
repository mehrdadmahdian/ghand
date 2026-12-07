package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/ghandeparsi/api/internal/server"
	"github.com/ghandeparsi/api/internal/store"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
)

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	appOrigin := strings.TrimRight(env("APP_ORIGIN", "http://localhost:8080"), "/")
	cfg := server.Config{
		AppOrigin:     appOrigin,
		SecureCookies: env("COOKIE_SECURE", "false") == "true",
		TrustProxy:    env("TRUST_PROXY", "false") == "true",
	}
	if id, secret := os.Getenv("GOOGLE_CLIENT_ID"), os.Getenv("GOOGLE_CLIENT_SECRET"); id != "" && secret != "" {
		cfg.Google = &oauth2.Config{
			ClientID:     id,
			ClientSecret: secret,
			RedirectURL:  appOrigin + "/api/auth/google/callback",
			Scopes:       []string{"openid", "email", "profile"},
			Endpoint:     google.Endpoint,
		}
		slog.Info("google sign-in enabled")
	}

	cfg.Mailer = &server.Mailer{
		Host: os.Getenv("SMTP_HOST"), Port: env("SMTP_PORT", "587"),
		User: os.Getenv("SMTP_USER"), Pass: os.Getenv("SMTP_PASS"),
		From: env("MAIL_FROM", "قند پارسی <no-reply@localhost>"),
	}
	if !cfg.Mailer.Enabled() {
		slog.Warn("SMTP_HOST not set: emails are logged, not sent")
	}
	for _, e := range strings.Split(os.Getenv("ADMIN_EMAILS"), ",") {
		if e = strings.ToLower(strings.TrimSpace(e)); e != "" {
			cfg.AdminEmails = append(cfg.AdminEmails, e)
		}
	}
	digestEvery, err := time.ParseDuration(env("DIGEST_EVERY", "24h"))
	if err != nil || digestEvery < time.Minute {
		digestEvery = 24 * time.Hour
	}

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		slog.Error("DATABASE_URL is required")
		os.Exit(1)
	}
	st, err := store.Open(ctx, dbURL)
	if err != nil {
		slog.Error("database", "err", err)
		os.Exit(1)
	}
	defer st.Close()
	if err := st.Migrate(ctx); err != nil {
		slog.Error("migrate", "err", err)
		os.Exit(1)
	}
	if err := st.EnsureAdmins(ctx, cfg.AdminEmails); err != nil {
		slog.Error("admins", "err", err)
	}
	api := server.New(cfg, st)
	go api.RunDigest(ctx, digestEvery)

	go func() {
		t := time.NewTicker(time.Hour)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				st.PurgeExpiredSessions(ctx)
			}
		}
	}()

	srv := &http.Server{
		Addr:              ":" + env("PORT", "8000"),
		Handler:           api.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 16,
	}
	go func() {
		slog.Info("listening", "addr", srv.Addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server", "err", err)
			stop()
		}
	}()
	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	srv.Shutdown(shutdownCtx)
}
