package server

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/ghandeparsi/api/internal/store"
	"golang.org/x/crypto/bcrypt"
)

const (
	verifyTTL = 48 * time.Hour // link to confirm an address
	resetTTL  = time.Hour      // link to pick a new password
)

// sendVerification mails a one-time link that confirms the account's address.
// It runs in the background so a slow mail server doesn't slow sign-up.
func (s *Server) sendVerification(ctx context.Context, u *store.User) {
	tok := randomToken(32)
	if err := s.st.IssueAuthToken(ctx, u.ID, "verify", hashToken(tok), verifyTTL); err != nil {
		slog.Error("verify token", "err", err)
		return
	}
	body := "سلام " + u.DisplayName + "،\n\n" +
		"برای تأیید ایمیلت روی این پیوند بزن (تا ۴۸ ساعت معتبر است):\n\n" +
		s.cfg.AppOrigin + "/verify?token=" + tok + "\n\n" +
		"اگر تو ثبت‌نام نکردی، این ایمیل رو نادیده بگیر.\n\n— قند پارسی\n"
	if err := s.cfg.Mailer.Send(u.Email, "تأیید ایمیل قند پارسی", body, nil); err != nil {
		slog.Error("verify mail", "err", err)
	}
}

// sendReset mails a one-time link to choose a new password (valid for an hour).
func (s *Server) sendReset(ctx context.Context, u *store.User) {
	tok := randomToken(32)
	if err := s.st.IssueAuthToken(ctx, u.ID, "reset", hashToken(tok), resetTTL); err != nil {
		slog.Error("reset token", "err", err)
		return
	}
	body := "سلام " + u.DisplayName + "،\n\n" +
		"برای ساختن گذرواژه‌ی تازه روی این پیوند بزن (یک ساعت معتبر است):\n\n" +
		s.cfg.AppOrigin + "/reset?token=" + tok + "\n\n" +
		"اگر تو این درخواست را نداده‌ای، این ایمیل رو نادیده بگیر؛ گذرواژه‌ات عوض نمی‌شود.\n\n— قند پارسی\n"
	if err := s.cfg.Mailer.Send(u.Email, "بازیابی گذرواژه‌ی قند پارسی", body, nil); err != nil {
		slog.Error("reset mail", "err", err)
	}
}

// handleResendVerify sends a fresh confirmation link to the signed-in person.
func (s *Server) handleResendVerify(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	if u.EmailVerified {
		w.WriteHeader(204)
		return
	}
	go s.sendVerification(context.WithoutCancel(r.Context()), u)
	w.WriteHeader(204)
}

type tokenBody struct {
	Token string `json:"token"`
}

// handleVerifyEmail consumes a confirmation link.
func (s *Server) handleVerifyEmail(w http.ResponseWriter, r *http.Request) {
	var b tokenBody
	if !readJSON(w, r, &b) {
		return
	}
	uid, err := s.st.ConsumeAuthToken(r.Context(), hashToken(b.Token), "verify")
	if isNotFound(err) {
		writeErr(w, 400, "این پیوند دیگر معتبر نیست. از «ارسال دوباره» استفاده کن.")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	if err := s.st.MarkEmailVerified(r.Context(), uid); err != nil {
		s.internal(w, err)
		return
	}
	u, err := s.st.UserByID(r.Context(), uid)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, me(u))
}

type emailBody struct {
	Email string `json:"email"`
}

// handleForgot always answers the same way, so it can't be used to find out
// which emails have accounts.
func (s *Server) handleForgot(w http.ResponseWriter, r *http.Request) {
	var b emailBody
	if !readJSON(w, r, &b) {
		return
	}
	done := func() {
		writeJSON(w, 200, map[string]string{"message": "اگر این ایمیل حساب داشته باشد، پیوند بازیابی فرستاده شد. صندوق ورودی و هرزنامه را نگاه کن."})
	}
	email, ok := normalizeEmail(b.Email)
	if !ok {
		done()
		return
	}
	u, err := s.st.UserByEmail(r.Context(), email)
	if err != nil {
		if !isNotFound(err) {
			s.internal(w, err)
			return
		}
		done()
		return
	}
	if !u.IsBlocked() {
		go s.sendReset(context.WithoutCancel(r.Context()), u)
	}
	done()
}

type resetBody struct {
	Token    string `json:"token"`
	Password string `json:"password"`
}

// handleReset sets a new password from a reset link and signs out other sessions.
func (s *Server) handleReset(w http.ResponseWriter, r *http.Request) {
	var b resetBody
	if !readJSON(w, r, &b) {
		return
	}
	if len(b.Password) < 8 || len(b.Password) > 72 {
		writeErr(w, 400, "گذرواژه باید بین ۸ تا ۷۲ نویسه باشد")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(b.Password), bcryptCost)
	if err != nil {
		s.internal(w, err)
		return
	}
	uid, err := s.st.ConsumeAuthToken(r.Context(), hashToken(b.Token), "reset")
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, 400, "این پیوند دیگر معتبر نیست. یک پیوند تازه بخواه.")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	if err := s.st.ResetPassword(r.Context(), uid, string(hash)); err != nil {
		s.internal(w, err)
		return
	}
	w.WriteHeader(204)
}

// requireVerified lets only people with a confirmed address vote or suggest
// (launch item 2). Use it after requireUser.
func (s *Server) requireVerified(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if u := currentUser(r); u != nil && !u.EmailVerified {
			writeErr(w, 403, "اول ایمیلت را تأیید کن؛ پیوندش را در ایمیل خوش‌آمد پیدا می‌کنی.")
			return
		}
		next.ServeHTTP(w, r)
	})
}
