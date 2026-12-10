package server

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/ghandeparsi/api/internal/store"
)

// ---- following ----

func (s *Server) handleFollow(follow bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(r)
		if !ok {
			writeErr(w, 404, "پیدا نشد")
			return
		}
		var err error
		if follow {
			err = s.st.Follow(r.Context(), currentUser(r).ID, id)
		} else {
			err = s.st.Unfollow(r.Context(), currentUser(r).ID, id)
		}
		if err != nil {
			s.internal(w, err)
			return
		}
		n, following, _ := s.st.FollowInfo(r.Context(), id, currentUser(r).ID)
		writeJSON(w, 200, map[string]any{"followers": n, "following": following})
	}
}

// ---- notifications ----

func (s *Server) handleNotifications(w http.ResponseWriter, r *http.Request) {
	list, err := s.st.ListNotifications(r.Context(), currentUser(r).ID, 60)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"notifications": list})
}

func (s *Server) handleUnread(w http.ResponseWriter, r *http.Request) {
	n, err := s.st.UnreadCount(r.Context(), currentUser(r).ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]int{"unread": n})
}

func (s *Server) handleMarkRead(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs []int64 `json:"ids"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if len(req.IDs) > 200 {
		req.IDs = req.IDs[:200]
	}
	s.done(w, s.st.MarkRead(r.Context(), currentUser(r).ID, req.IDs))
}

func (s *Server) handleGetPrefs(w http.ResponseWriter, r *http.Request) {
	p, err := s.st.NotifyPrefs(r.Context(), currentUser(r).ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"prefs": p, "kinds": store.NotifyKinds,
		"emailVerified": currentUser(r).EmailVerified, "emailEnabled": s.cfg.Mailer.Enabled()})
}

func (s *Server) handleSetPrefs(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Prefs map[string]store.NotifyPref `json:"prefs"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if err := s.st.SetNotifyPrefs(r.Context(), currentUser(r).ID, req.Prefs); err != nil {
		s.internal(w, err)
		return
	}
	s.handleGetPrefs(w, r)
}

// ---- authors editing their own work ----

func (s *Server) ownerEditErr(w http.ResponseWriter, err error, locked string) {
	switch {
	case errors.Is(err, store.ErrForbidden):
		writeErr(w, 403, "فقط نویسنده می‌تواند این را ویرایش کند")
	case errors.Is(err, store.ErrLocked):
		writeErr(w, 409, locked)
	case errors.Is(err, store.ErrDuplicate):
		writeErr(w, 409, "این از قبل هست")
	default:
		s.done(w, err)
	}
}

func (s *Server) handleOwnerEditWord(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Term    string `json:"term"`
		Context string `json:"context"`
		Kind    string `json:"kind"`
		TermEn  string `json:"termEn"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	in, err := CleanQueueInput(store.QueueInput{Term: req.Term, Context: req.Context, Kind: req.Kind})
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	termEn, ok := cleanTermEn(req.TermEn)
	if !ok {
		writeErr(w, 400, "شکل انگلیسی حداکثر ۶۰ نویسه‌ی لاتین است")
		return
	}
	err = s.st.OwnerEditWord(r.Context(), id, currentUser(r).ID, in.Term, in.Context, in.Kind)
	if err == nil {
		// The English form is a label, so the author may change it at any time.
		err = s.st.SetTermEn(r.Context(), id, termEn)
		s.audit(r, "owner.word_edit", "word", id, in.Term)
	}
	s.ownerEditErr(w, err, "این واژه رأی گرفته؛ خود واژه و نوعش دیگر عوض نمی‌شود، ولی جمله‌ی نمونه را می‌توانی عوض کنی")
}

func (s *Server) handleOwnerEditSuggestion(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Text    string `json:"text"`
		Note    string `json:"note"`
		Example string `json:"example"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	text, note, example := cleanText(req.Text), cleanParagraph(req.Note), cleanText(req.Example)
	if runeLen(example) > 300 {
		writeErr(w, 400, "جمله‌ی نمونه حداکثر ۳۰۰ نویسه است")
		return
	}
	if n := runeLen(text); n < 1 || n > 60 {
		writeErr(w, 400, "پیشنهاد باید بین ۱ تا ۶۰ نویسه باشد")
		return
	}
	if runeLen(note) > 300 {
		writeErr(w, 400, "توضیح حداکثر ۳۰۰ نویسه است")
		return
	}
	_, err := s.st.OwnerEditSuggestion(r.Context(), id, currentUser(r).ID, text, note, example)
	if err == nil {
		s.audit(r, "owner.suggestion_edit", "suggestion", id, text)
	}
	s.ownerEditErr(w, err, "این پیشنهاد رأی گرفته؛ خودش دیگر عوض نمی‌شود، ولی توضیحش را می‌توانی عوض کنی")
}

// ---- email ----

// RunNotifyMail emails waiting notifications every few minutes, one message
// per person, so a busy word doesn't flood anyone's inbox.
func (s *Server) RunNotifyMail(ctx context.Context) {
	t := time.NewTicker(5 * time.Minute)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.sendNotifyMail(ctx)
		}
	}
}

func notifyLine(n store.Notification) string {
	switch n.Kind {
	case "suggestion":
		return fmt.Sprintf("پیشنهاد تازه برای «%s»: %s", n.WordTerm, n.Suggestion)
	case "lead":
		return fmt.Sprintf("پیشنهاد پیشتاز «%s» عوض شد: حالا «%s» جلوست", n.WordTerm, n.Suggestion)
	case "votes":
		return fmt.Sprintf("پیشنهاد تو، «%s» برای «%s»، به %s رأی رسید", n.Suggestion, n.WordTerm, faDigits(atoi(n.Detail)))
	case "comment":
		return fmt.Sprintf("حرف تازه در گفت‌وگوی «%s»: %s", n.WordTerm, n.Detail)
	case "reply":
		return fmt.Sprintf("کسی در گفت‌وگوی «%s» جوابت را داد: %s", n.WordTerm, n.Detail)
	case "note":
		return fmt.Sprintf("شعر یا نمونه‌ی تازه برای «%s»: %s", n.WordTerm, n.Detail)
	case "review":
		if n.Detail == "added" {
			return fmt.Sprintf("واژه‌ی «%s» که فرستادی بررسی شد و جداگانه منتشر شد", n.WordTerm)
		}
		return fmt.Sprintf("«%s» از قبل در سایت بود؛ پیشنهادهایت به همان واژه اضافه شد", n.WordTerm)
	}
	return n.WordTerm
}

func atoi(s string) int {
	n := 0
	for _, r := range s {
		if r >= '0' && r <= '9' {
			n = n*10 + int(r-'0')
		}
	}
	return n
}

func (s *Server) sendNotifyMail(ctx context.Context) {
	batches, err := s.st.PendingEmails(ctx, 2*time.Minute)
	if err != nil {
		slog.Error("pending notification emails", "err", err)
		return
	}
	for _, b := range batches {
		var body strings.Builder
		fmt.Fprintf(&body, "سلام %s،\n\nاز آخرین نامه این‌ها پیش آمده:\n\n", b.Name)
		ids := make([]int64, 0, len(b.Items))
		for _, n := range b.Items {
			ids = append(ids, n.ID)
			fmt.Fprintf(&body, "• %s\n", notifyLine(n))
			if n.WordID != nil {
				fmt.Fprintf(&body, "  %s/w/%d\n", s.cfg.AppOrigin, *n.WordID)
			}
		}
		fmt.Fprintf(&body, "\nاین نامه‌ها را از تنظیمات حسابت کم یا خاموش کن:\n%s/settings\n\nقند پارسی\n", s.cfg.AppOrigin)
		subject := "خبرهای تازه از واژه‌هایی که دنبال می‌کنی"
		if err := s.cfg.Mailer.Send(b.Email, subject, body.String(), nil); err != nil {
			slog.Error("send notification email", "err", err)
			continue
		}
		s.st.MarkEmailed(ctx, ids)
	}
}
