package server

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/ghandeparsi/api/internal/store"
)

type contactReq struct {
	Name  string `json:"name"`
	Email string `json:"email"`
	Body  string `json:"body"`
}

func (s *Server) handleContact(w http.ResponseWriter, r *http.Request) {
	var req contactReq
	if !readJSON(w, r, &req) {
		return
	}
	name, body := cleanText(req.Name), cleanParagraph(req.Body)
	email := ""
	if req.Email != "" {
		var ok bool
		if email, ok = normalizeEmail(req.Email); !ok {
			writeErr(w, 400, "ایمیل درست نیست")
			return
		}
	}
	if n := runeLen(body); n < 5 || n > 2000 {
		writeErr(w, 400, "پیام باید بین ۵ تا ۲۰۰۰ نویسه باشد")
		return
	}
	if runeLen(name) > 60 {
		writeErr(w, 400, "نام خیلی بلند است")
		return
	}
	var uid *int64
	if u := currentUser(r); u != nil {
		uid = &u.ID
		if email == "" {
			email = u.Email
		}
		if name == "" {
			name = u.DisplayName
		}
	}
	if err := s.st.CreateContactMessage(r.Context(), uid, name, email, body); err != nil {
		s.internal(w, err)
		return
	}
	w.WriteHeader(204)
}

// ---- email digest subscription ----

type subscribeReq struct {
	Email string `json:"email"`
}

func (s *Server) handleSubscribe(w http.ResponseWriter, r *http.Request) {
	var req subscribeReq
	if !readJSON(w, r, &req) {
		return
	}
	u := currentUser(r)
	email, verified := "", false
	var uid *int64
	if u != nil {
		email, verified, uid = u.Email, u.EmailVerified, &u.ID
	} else {
		var ok bool
		if email, ok = normalizeEmail(req.Email); !ok {
			writeErr(w, 400, "ایمیل درست نیست")
			return
		}
	}
	sub, err := s.st.Subscribe(r.Context(), email, uid, verified)
	if err != nil {
		s.internal(w, err)
		return
	}
	if sub.ConfirmedAt != nil {
		writeJSON(w, 200, map[string]string{"status": "active"})
		return
	}
	link := fmt.Sprintf("%s/subscribe/confirm?token=%s", s.cfg.AppOrigin, sub.Token)
	body := fmt.Sprintf("سلام!\n\nخواسته بودی وقتی واژه‌ی تازه‌ای منتظر رأیه خبرت کنیم. فقط این پیوند رو باز کن تا مطمئن بشیم ایمیل خودته:\n\n%s\n\nاگه تو نخواسته بودی، این ایمیل رو نادیده بگیر؛ دیگه چیزی نمی‌فرستیم.\n\n—\nقند پارسی\n", link)
	if err := s.cfg.Mailer.Send(email, "خبرنامه‌ی قند پارسی رو تأیید کن", body, nil); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]string{"status": "pending"})
}

func (s *Server) handleSubscribeStatus(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	if u == nil {
		writeJSON(w, 200, map[string]string{"status": "none"})
		return
	}
	sub, err := s.st.SubscriptionByEmail(r.Context(), u.Email)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeJSON(w, 200, map[string]string{"status": "none"})
	case err != nil:
		s.internal(w, err)
	case sub.ConfirmedAt == nil:
		writeJSON(w, 200, map[string]string{"status": "pending"})
	default:
		writeJSON(w, 200, map[string]string{"status": "active", "token": sub.Token})
	}
}

func tokenParam(r *http.Request) string {
	t := r.URL.Query().Get("token")
	if len(t) > 100 {
		return ""
	}
	return t
}

func (s *Server) handleSubscribeConfirm(w http.ResponseWriter, r *http.Request) {
	if t := tokenParam(r); t != "" {
		s.done(w, s.st.ConfirmSubscription(r.Context(), t))
		return
	}
	writeErr(w, 404, "پیوند درست نیست")
}

func (s *Server) handleUnsubscribe(w http.ResponseWriter, r *http.Request) {
	t := tokenParam(r)
	if t == "" {
		// Signed-in users can turn it off from their profile without a token.
		if u := currentUser(r); u != nil && r.Header.Get("X-Requested-With") == "ghande" {
			s.done(w, s.st.UnsubscribeEmail(r.Context(), u.Email))
			return
		}
		writeErr(w, 404, "پیوند درست نیست")
		return
	}
	err := s.st.Unsubscribe(r.Context(), t)
	if isNotFound(err) {
		err = nil // already gone: same outcome for the person
	}
	s.done(w, err)
}
