// Package server is the HTTP API of Ghande Parsi.
package server

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/ghandeparsi/api/internal/store"
	"golang.org/x/oauth2"
)

type Config struct {
	AppOrigin     string // e.g. http://localhost:8080 — where the web app is served
	SecureCookies bool
	TrustProxy    bool // read client IP from X-Forwarded-For (only behind our nginx)
	Google        *oauth2.Config
	Mailer        *Mailer
	PublishPerDay int    // default for the publishing queue; the admin panel can override it
	ImageDir      string // where share-card library pictures are stored (a volume)
	DemoEnabled   bool   // local build only: demo data tools (see demo.Enabled)
}

type Server struct {
	cfg       Config
	st        *store.Store
	authLimit *rateLimiter
	postLimit *rateLimiter
}

func New(cfg Config, st *store.Store) *Server {
	return &Server{
		cfg:       cfg,
		st:        st,
		authLimit: newRateLimiter(10, time.Minute), // 10 auth attempts / minute / IP
		postLimit: newRateLimiter(60, time.Minute), // 60 writes / minute / IP
	}
}

type ctxKey int

const userKey ctxKey = 1

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, map[string]string{"status": "ok"}) })
	mux.HandleFunc("GET /api/stats", s.handleStats)
	mux.HandleFunc("GET /api/site", s.handleSite)

	// Auth
	mux.HandleFunc("GET /api/auth/providers", s.handleProviders)
	mux.Handle("POST /api/auth/register", s.limit(s.authLimit, s.handleRegister))
	mux.Handle("POST /api/auth/login", s.limit(s.authLimit, s.handleLogin))
	mux.HandleFunc("POST /api/auth/logout", s.handleLogout)
	mux.HandleFunc("GET /api/auth/me", s.handleMe)
	mux.Handle("POST /api/auth/verify", s.limit(s.authLimit, s.handleVerifyEmail))
	mux.Handle("POST /api/auth/verify/resend", s.requireUser(s.limit(s.authLimit, s.handleResendVerify)))
	mux.Handle("POST /api/auth/forgot", s.limit(s.authLimit, s.handleForgot))
	mux.Handle("POST /api/auth/reset", s.limit(s.authLimit, s.handleReset))
	mux.Handle("GET /api/auth/google/start", s.limit(s.authLimit, s.handleGoogleStart))
	mux.HandleFunc("GET /api/auth/google/callback", s.handleGoogleCallback)

	// Words / referendums
	mux.HandleFunc("GET /api/words", s.handleListWords)
	mux.Handle("POST /api/words", s.requireUser(s.limit(s.postLimit, s.handleCreateWord)))
	mux.HandleFunc("GET /api/words/similar", s.handleSimilarWords)
	mux.HandleFunc("GET /api/words/near", s.handleNearWords)
	mux.HandleFunc("GET /api/words/{id}", s.handleGetWord)
	mux.Handle("POST /api/words/{id}/suggestions", s.requireUser(s.requireVerified(s.limit(s.postLimit, s.handleCreateSuggestion))))
	mux.Handle("PUT /api/suggestions/{id}/vote", s.requireUser(s.requireVerified(s.limit(s.postLimit, s.handleVote))))

	// People
	mux.HandleFunc("GET /api/users/{username}", s.handleProfile)
	mux.HandleFunc("GET /api/og/words/{id}", s.handleOG)
	mux.HandleFunc("GET /api/og/words/{id}/card.png", s.handleOGImage)
	mux.Handle("PATCH /api/me", s.requireUser(s.limit(s.postLimit, s.handleUpdateMe)))
	mux.Handle("DELETE /api/me", s.requireUser(s.limit(s.postLimit, s.handleDeleteMe)))
	mux.Handle("POST /api/words/{id}/report", s.requireUser(s.limit(s.postLimit, s.handleReport)))

	// Contact & email digest
	mux.Handle("POST /api/contact", s.limit(s.authLimit, s.handleContact))
	mux.Handle("POST /api/subscribe", s.limit(s.authLimit, s.handleSubscribe))
	mux.HandleFunc("GET /api/subscribe/status", s.handleSubscribeStatus)
	mux.HandleFunc("POST /api/subscribe/confirm", s.handleSubscribeConfirm)
	mux.HandleFunc("POST /api/unsubscribe", s.handleUnsubscribe) // also RFC 8058 one-click from mail apps

	// Authors edit their own words and suggestions.
	mux.Handle("PATCH /api/words/{id}", s.requireUser(s.limit(s.postLimit, s.handleOwnerEditWord)))
	mux.Handle("PATCH /api/suggestions/{id}", s.requireUser(s.limit(s.postLimit, s.handleOwnerEditSuggestion)))

	// Following words and notifications.
	mux.Handle("PUT /api/words/{id}/follow", s.requireUser(s.limit(s.postLimit, s.handleFollow(true))))
	mux.Handle("DELETE /api/words/{id}/follow", s.requireUser(s.limit(s.postLimit, s.handleFollow(false))))
	mux.Handle("GET /api/notifications", s.requireUser(http.HandlerFunc(s.handleNotifications)))
	mux.Handle("GET /api/notifications/unread", s.requireUser(http.HandlerFunc(s.handleUnread)))
	mux.Handle("POST /api/notifications/read", s.requireUser(http.HandlerFunc(s.handleMarkRead)))
	mux.Handle("GET /api/me/notify", s.requireUser(http.HandlerFunc(s.handleGetPrefs)))
	mux.Handle("PUT /api/me/notify", s.requireUser(s.limit(s.postLimit, s.handleSetPrefs)))
	mux.Handle("PUT /api/me/theme", s.requireUser(s.limit(s.postLimit, s.handleSetMyTheme)))
	mux.Handle("PUT /api/adult", s.limit(s.postLimit, s.handleSetAdult))

	// Discussion (its own page) and poems/quotes/usage notes on a word.
	mux.HandleFunc("GET /api/words/{id}/comments", s.handleComments)
	mux.Handle("POST /api/words/{id}/comments", s.requireUser(s.limit(s.postLimit, s.handleCreateComment)))
	mux.Handle("PATCH /api/comments/{id}", s.requireUser(s.limit(s.postLimit, s.handleEditComment)))
	mux.Handle("DELETE /api/comments/{id}", s.requireUser(s.limit(s.postLimit, s.handleDeleteComment)))
	mux.Handle("POST /api/words/{id}/notes", s.requireUser(s.limit(s.postLimit, s.handleCreateNote)))
	mux.Handle("PATCH /api/notes/{id}", s.requireUser(s.limit(s.postLimit, s.handleEditNote)))
	mux.Handle("DELETE /api/notes/{id}", s.requireUser(s.limit(s.postLimit, s.handleDeleteNote)))
	mux.Handle("PUT /api/comments/{id}/vote", s.requireUser(s.limit(s.postLimit, s.handleTalkVote(false, true))))
	mux.Handle("DELETE /api/comments/{id}/vote", s.requireUser(s.limit(s.postLimit, s.handleTalkVote(false, false))))
	mux.Handle("PUT /api/notes/{id}/vote", s.requireUser(s.limit(s.postLimit, s.handleTalkVote(true, true))))
	mux.Handle("DELETE /api/notes/{id}/vote", s.requireUser(s.limit(s.postLimit, s.handleTalkVote(true, false))))

	// Owner (or staff) picks the share-card look.
	mux.Handle("PUT /api/words/{id}/no-need", s.requireUser(s.limit(s.postLimit, s.handleNoNeed)))
	mux.Handle("POST /api/words/{id}/senses", s.requireUser(s.limit(s.postLimit, s.handleAddSense)))
	mux.Handle("PATCH /api/senses/{id}", s.requireUser(s.limit(s.postLimit, s.handleEditSense)))
	mux.Handle("DELETE /api/senses/{id}", s.requireUser(s.limit(s.postLimit, s.handleDeleteSense)))
	mux.Handle("PUT /api/words/{id}/card", s.requireUser(s.limit(s.postLimit, s.handleCardStyle)))
	mux.HandleFunc("GET /api/categories", s.handleCategories)
	mux.HandleFunc("GET /api/card-images", s.handleCardImages)
	mux.HandleFunc("GET /api/card-images/{file}", s.handleCardImageFile)

	// Staff. Each route needs one permission; the super admin has them all.
	perm := s.requirePerm
	mux.Handle("GET /api/admin/overview", s.requireStaff(s.handleAdminOverview))
	mux.Handle("GET /api/admin/reports", perm("reports.manage", s.handleAdminReports))
	mux.Handle("POST /api/admin/reports/{id}/resolve", perm("reports.manage", s.handleAdminResolveReport))

	mux.Handle("GET /api/admin/users", perm("users.view", s.handleAdminUsers))
	mux.Handle("POST /api/admin/users/{id}/block", perm("users.manage", s.handleAdminBlock))
	mux.Handle("PUT /api/admin/users/{id}/flag", perm("users.manage", s.handleAdminFlagUser))
	mux.Handle("POST /api/admin/users/{id}/signout", perm("users.manage", s.handleAdminSignOut))
	mux.Handle("PATCH /api/admin/users/{id}", perm("users.manage", s.handleAdminEditUser))
	mux.Handle("DELETE /api/admin/users/{id}/votes", perm("users.manage", s.handleAdminWipeVotes))
	mux.Handle("DELETE /api/admin/users/{id}/content", perm("users.manage", s.handleAdminDeleteContent))
	mux.Handle("DELETE /api/admin/users/{id}", perm("users.manage", s.handleAdminDeleteUser))

	mux.Handle("GET /api/admin/words", perm("words.moderate", s.handleAdminWords))
	mux.Handle("POST /api/admin/words/{id}/hide", perm("words.moderate", s.handleAdminHideWord))
	mux.Handle("PATCH /api/admin/words/{id}", perm("words.moderate", s.handleAdminEditWord))
	mux.Handle("DELETE /api/admin/words/{id}", perm("words.moderate", s.handleAdminDeleteWord))
	mux.Handle("PUT /api/admin/words/{id}/categories", perm("words.moderate", s.handleAdminWordCategories))
	mux.Handle("POST /api/admin/categories", perm("words.moderate", s.handleAdminCreateCategory))
	mux.Handle("PATCH /api/admin/categories/{id}", perm("words.moderate", s.handleAdminUpdateCategory))
	mux.Handle("DELETE /api/admin/categories/{id}", perm("words.moderate", s.handleAdminDeleteCategory))
	mux.Handle("DELETE /api/admin/suggestions/{id}", perm("suggestions.moderate", s.handleAdminDeleteSuggestion))
	mux.Handle("PATCH /api/admin/suggestions/{id}", perm("suggestions.moderate", s.handleAdminEditSuggestion))
	mux.Handle("GET /api/admin/dupes", perm("words.moderate", s.handleAdminDupes))
	mux.Handle("POST /api/admin/dupes/{id}/merge", perm("words.moderate", s.handleAdminMergeDupe))
	mux.Handle("POST /api/admin/dupes/{id}/add", perm("words.moderate", s.handleAdminAddDupe))

	mux.Handle("GET /api/admin/messages", perm("messages.read", s.handleAdminMessages))
	mux.Handle("POST /api/admin/messages/{id}/read", perm("messages.read", s.handleAdminReadMessage))

	mux.Handle("GET /api/admin/queue", perm("queue.manage", s.handleAdminQueue))
	mux.Handle("POST /api/admin/queue", perm("queue.manage", s.handleAdminQueueAdd))
	mux.Handle("PUT /api/admin/queue/settings", perm("queue.manage", s.handleAdminQueueSettings))
	mux.Handle("POST /api/admin/queue/{id}/publish", perm("queue.manage", s.handleAdminQueueAction("queue.publish", s.st.PublishQueued)))
	mux.Handle("POST /api/admin/queue/{id}/front", perm("queue.manage", s.handleAdminQueueAction("queue.front", s.st.MoveQueuedToFront)))
	mux.Handle("DELETE /api/admin/queue/{id}", perm("queue.manage", s.handleAdminQueueAction("queue.remove", s.st.RemoveQueued)))

	mux.Handle("GET /api/admin/card-images", perm("images.manage", s.handleAdminCardImages))
	mux.Handle("POST /api/admin/card-images", perm("images.manage", s.handleAdminUploadCardImage))
	mux.Handle("PUT /api/admin/card-images/order", perm("images.manage", s.handleAdminOrderCardImages))
	mux.Handle("PATCH /api/admin/card-images/{id}", perm("images.manage", s.handleAdminEditCardImage))
	mux.Handle("DELETE /api/admin/card-images/{id}", perm("images.manage", s.handleAdminDeleteCardImage))

	// «۱۸+» marks.
	mux.Handle("PUT /api/admin/words/{id}/adult", perm("words.moderate", s.handleAdminWordAdult))
	mux.Handle("PUT /api/admin/suggestions/{id}/adult", perm("suggestions.moderate", s.handleAdminSuggestionAdult))

	// Super admin only: roles, who holds them, and the action log.
	mux.Handle("GET /api/admin/roles", s.requireSuper(s.handleAdminRoles))
	mux.Handle("POST /api/admin/roles", s.requireSuper(s.handleAdminCreateRole))
	mux.Handle("PUT /api/admin/roles/{id}", s.requireSuper(s.handleAdminUpdateRole))
	mux.Handle("DELETE /api/admin/roles/{id}", s.requireSuper(s.handleAdminDeleteRole))
	mux.Handle("PUT /api/admin/users/{id}/role", s.requireSuper(s.handleAdminAssignRole))
	mux.Handle("GET /api/admin/log", s.requireSuper(s.handleAdminLog))

	// Demo data, local builds only (demo.Enabled). Seed/wipe answer 404 elsewhere.
	mux.Handle("GET /api/admin/demo", s.requireSuper(s.handleAdminDemoStatus))
	mux.Handle("POST /api/admin/demo/seed", s.requireSuper(s.handleAdminDemoSeed))
	mux.Handle("POST /api/admin/demo/wipe", s.requireSuper(s.handleAdminDemoWipe))
	mux.Handle("PUT /api/admin/site/theme", s.requireSuper(s.handleAdminSiteTheme))

	return s.recoverer(s.securityHeaders(s.csrf(s.loadUser(mux))))
}

// ---- middleware ----

func (s *Server) recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				slog.Error("panic", "err", v, "path", r.URL.Path)
				writeErr(w, 500, "یه مشکلی پیش اومد؛ دوباره امتحان کن")
			}
		}()
		next.ServeHTTP(w, r)
	})
}

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Cache-Control", "no-store")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		next.ServeHTTP(w, r)
	})
}

// csrf: cookies are SameSite=Lax, and on top of that every state-changing
// request must come from our own origin and carry a custom header, which a
// cross-site form cannot set without a CORS preflight (that we never allow).
func (s *Server) csrf(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
			next.ServeHTTP(w, r)
			return
		}
		// One-click unsubscribe from mail apps: authorised by its secret token alone.
		if r.URL.Path == "/api/unsubscribe" {
			next.ServeHTTP(w, r)
			return
		}
		if r.Header.Get("X-Requested-With") != "ghande" {
			writeErr(w, 403, "درخواست نامعتبر")
			return
		}
		if o := r.Header.Get("Origin"); o != "" && !sameOrigin(o, s.cfg.AppOrigin) {
			writeErr(w, 403, "مبدأ درخواست مجاز نیست")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func sameOrigin(a, b string) bool {
	ua, err1 := url.Parse(a)
	ub, err2 := url.Parse(b)
	return err1 == nil && err2 == nil && ua.Scheme == ub.Scheme && ua.Host == ub.Host
}

func (s *Server) loadUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if c, err := r.Cookie(sessionCookie); err == nil && c.Value != "" {
			if u, err := s.st.UserBySession(r.Context(), hashToken(c.Value)); err == nil && !u.IsBlocked() {
				if err := s.st.LoadPermissions(r.Context(), u); err != nil {
					slog.Error("load permissions", "err", err)
				}
				r = r.WithContext(context.WithValue(r.Context(), userKey, u))
			}
		}
		next.ServeHTTP(w, r)
	})
}

func currentUser(r *http.Request) *store.User {
	u, _ := r.Context().Value(userKey).(*store.User)
	return u
}

func viewerID(r *http.Request) int64 {
	if u := currentUser(r); u != nil {
		return u.ID
	}
	return 0
}

func (s *Server) requireUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if currentUser(r) == nil {
			writeErr(w, 401, "برای این کار اول وارد شو")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// Staff routes answer 404 to everyone else, so the panel's API isn't advertised.

func (s *Server) requirePerm(p string, h http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !currentUser(r).Can(p) {
			writeErr(w, 404, "پیدا نشد")
			return
		}
		h(w, r)
	})
}

func (s *Server) requireStaff(h http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !currentUser(r).IsStaff() {
			writeErr(w, 404, "پیدا نشد")
			return
		}
		h(w, r)
	})
}

func (s *Server) requireSuper(h http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !currentUser(r).IsAdmin() {
			writeErr(w, 404, "پیدا نشد")
			return
		}
		h(w, r)
	})
}

func (s *Server) limit(rl *rateLimiter, h http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !rl.allow(s.clientIP(r)) {
			w.Header().Set("Retry-After", "60")
			writeErr(w, 429, "یه کم تند رفتی! چند لحظه صبر کن")
			return
		}
		h(w, r)
	})
}

func (s *Server) clientIP(r *http.Request) string {
	if s.cfg.TrustProxy {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			parts := strings.Split(xff, ",")
			return strings.TrimSpace(parts[len(parts)-1])
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// ---- helpers ----

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func readJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	return readJSONMax(w, r, dst, 32<<10)
}

func readJSONMax(w http.ResponseWriter, r *http.Request, dst any, limit int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		writeErr(w, 400, "بدنه‌ی درخواست نامعتبر است")
		return false
	}
	return true
}

func (s *Server) internal(w http.ResponseWriter, err error) {
	slog.Error("internal error", "err", err)
	writeErr(w, 500, "یه مشکلی پیش اومد؛ دوباره امتحان کن")
}

func isNotFound(err error) bool { return errors.Is(err, store.ErrNotFound) }
