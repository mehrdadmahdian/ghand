package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/ghandeparsi/api/internal/demo"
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
	cfg.DemoEnabled = demo.Enabled(appOrigin, cfg.SecureCookies)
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
	cfg.PublishPerDay = 5
	if n, err := strconv.Atoi(env("PUBLISH_PER_DAY", "5")); err == nil && n >= 0 && n <= 100 {
		cfg.PublishPerDay = n
	}
	cfg.ImageDir = env("IMAGE_DIR", "")
	if cfg.ImageDir != "" {
		if err := os.MkdirAll(cfg.ImageDir, 0o755); err != nil {
			slog.Error("IMAGE_DIR", "err", err)
		}
	} else {
		slog.Warn("IMAGE_DIR not set: the share-card picture library is off")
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
	// One-off operator command: api make-admin <email>
	if len(os.Args) == 3 && os.Args[1] == "make-admin" {
		if err := st.MakeAdmin(ctx, os.Args[2]); err != nil {
			if errors.Is(err, store.ErrNotFound) {
				fmt.Fprintf(os.Stderr, "no account with email %s\n", os.Args[2])
			} else {
				fmt.Fprintf(os.Stderr, "make-admin: %v\n", err)
			}
			st.Close()
			os.Exit(1)
		}
		fmt.Printf("%s is now admin\n", os.Args[2])
		return
	}
	// Operator command: api card-images-import <category> <file>... | <manifest.json>
	if len(os.Args) >= 3 && os.Args[1] == "card-images-import" {
		var items []server.ImportItem
		if len(os.Args) == 3 && strings.HasSuffix(os.Args[2], ".json") {
			raw, err := os.ReadFile(os.Args[2])
			if err == nil {
				err = json.Unmarshal(raw, &items)
			}
			if err != nil {
				fmt.Fprintf(os.Stderr, "card-images-import: %v\n", err)
				os.Exit(1)
			}
			base := filepath.Dir(os.Args[2])
			for i := range items {
				if !filepath.IsAbs(items[i].File) {
					items[i].File = filepath.Join(base, items[i].File)
				}
			}
		} else {
			for _, f := range os.Args[3:] {
				items = append(items, server.ImportItem{File: f, Category: os.Args[2]})
			}
		}
		n, err := server.ImportCardImages(ctx, st, cfg.ImageDir, items)
		fmt.Printf("added %d pictures\n", n)
		if err != nil {
			fmt.Fprintf(os.Stderr, "card-images-import: %v\n", err)
			os.Exit(1)
		}
		return
	}
	// Operator command: api card-images-builtin
	// Adds the built-in pictures (backend/cardbg) to the library again, even if
	// the library already has pictures. They are added automatically to an
	// empty library on first start.
	if len(os.Args) == 2 && os.Args[1] == "card-images-builtin" {
		n, err := server.SeedBuiltinCardImages(ctx, st, cfg.ImageDir, true)
		fmt.Printf("added %d pictures\n", n)
		if err != nil {
			fmt.Fprintf(os.Stderr, "card-images-builtin: %v\n", err)
			os.Exit(1)
		}
		return
	}
	// Operator command: api queue-import [--now] <file.json>
	// (array of {term, kind, context, suggestions, links: [{url, title, summary}]}).
	// --now publishes the words at once instead of queueing them.
	if len(os.Args) >= 3 && os.Args[1] == "queue-import" {
		now := len(os.Args) == 4 && os.Args[2] == "--now"
		raw, err := os.ReadFile(os.Args[len(os.Args)-1])
		var items []store.QueueInput
		if err == nil {
			err = json.Unmarshal(raw, &items)
		}
		if err != nil {
			fmt.Fprintf(os.Stderr, "queue-import: %v\n", err)
			os.Exit(1)
		}
		added, skipped, err := server.ImportQueue(ctx, st, items, now)
		for _, sk := range skipped {
			fmt.Println("skipped:", sk)
		}
		fmt.Printf("queued %d words\n", added)
		if err != nil {
			fmt.Fprintf(os.Stderr, "queue-import: %v\n", err)
			os.Exit(1)
		}
		return
	}
	// Local demo data only: api demo-seed [users] / api demo-wipe
	if len(os.Args) >= 2 && (os.Args[1] == "demo-seed" || os.Args[1] == "demo-wipe") {
		os.Exit(runDemo(ctx, st, appOrigin, os.Args[1:]))
	}
	if os.Getenv("ADMIN_EMAILS") != "" {
		slog.Warn("ADMIN_EMAILS is no longer used; make admins with: api make-admin <email>")
	}
	api := server.New(cfg, st)
	go api.RunDigest(ctx, digestEvery)
	go func() {
		if n, err := server.SeedBuiltinCardImages(ctx, st, cfg.ImageDir, false); err != nil {
			slog.Error("built-in card pictures", "err", err)
		} else if n > 0 {
			slog.Info("added built-in card pictures", "count", n)
		}
	}()
	go api.RunPublisher(ctx)
	go api.RunNotifyMail(ctx)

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

// runDemo guards the demo commands so they never touch a real site.
func runDemo(ctx context.Context, st *store.Store, appOrigin string, args []string) int {
	if os.Getenv("DEMO_SEED") != "1" {
		fmt.Fprintln(os.Stderr, "refusing: demo data is for local testing only; set DEMO_SEED=1 to run")
		return 2
	}
	if strings.HasPrefix(appOrigin, "https://") || os.Getenv("COOKIE_SECURE") == "true" {
		fmt.Fprintln(os.Stderr, "refusing: this looks like a live site (https / secure cookies)")
		return 2
	}
	var err error
	if args[0] == "demo-wipe" {
		err = demo.Wipe(ctx, st.DB)
	} else {
		users := 1000
		if len(args) > 1 {
			if _, e := fmt.Sscanf(args[1], "%d", &users); e != nil || users < 0 || users > 20000 {
				fmt.Fprintln(os.Stderr, "usage: demo-seed [users 0..20000]")
				return 2
			}
		}
		err = demo.Seed(ctx, st.DB, demo.Options{Users: users, WordsFile: os.Getenv("DEMO_WORDS"), Seed: uint64(time.Now().UnixNano())})
	}
	if err != nil {
		fmt.Fprintf(os.Stderr, "%s: %v\n", args[0], err)
		return 1
	}
	return 0
}
