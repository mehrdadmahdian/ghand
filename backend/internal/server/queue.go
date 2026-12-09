package server

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/ghandeparsi/api/internal/store"
)

const (
	settingPerDay      = "publish_per_day"
	settingLastPublish = "last_publish_at"
	maxPerDay          = 100
)

// CleanQueueInput checks and normalises one prepared word. It is shared by
// the admin API and the queue-import command.
func CleanQueueInput(in store.QueueInput) (store.QueueInput, error) {
	in.Term = cleanText(in.Term)
	in.Context = cleanParagraph(in.Context)
	if n := runeLen(in.Term); n < 1 || n > 60 {
		return in, errors.New("واژه باید بین ۱ تا ۶۰ نویسه باشد")
	}
	if runeLen(in.Context) > 500 {
		return in, errors.New("توضیح حداکثر ۵۰۰ نویسه است")
	}
	if in.Kind == "" {
		in.Kind = "find"
	}
	if in.Kind != "find" && in.Kind != "coin" {
		return in, errors.New("نوع واژه نامعتبر است")
	}
	var alts []string
	for _, a := range in.Suggestions {
		if a = cleanText(a); a == "" {
			continue
		}
		if runeLen(a) > 60 {
			return in, errors.New("هر پیشنهاد حداکثر ۶۰ نویسه است")
		}
		alts = append(alts, a)
		if len(alts) == 6 {
			break
		}
	}
	in.Suggestions = alts
	var links []store.QueueLink
	for _, l := range in.Links {
		l.URL, l.Title, l.Summary = CleanNoteURL(l.URL), cleanText(l.Title), cleanParagraph(l.Summary)
		if l.URL == "" {
			return in, errors.New("نشانی یکی از پیوندها درست نیست")
		}
		if n := runeLen(l.Summary); n < 1 || n > 600 {
			return in, errors.New("خلاصه‌ی هر پیوند باید بین ۱ تا ۶۰۰ نویسه باشد")
		}
		if runeLen(l.Title) > 120 {
			return in, errors.New("عنوان هر پیوند حداکثر ۱۲۰ نویسه است")
		}
		links = append(links, l)
		if len(links) == 20 {
			break
		}
	}
	in.Links = links
	return in, nil
}

// ImportQueue adds many words; duplicates and invalid rows are skipped.
// With publishNow they go live at once instead of waiting in the queue.
func ImportQueue(ctx context.Context, st *store.Store, items []store.QueueInput, publishNow bool) (added int, skipped []string, err error) {
	for _, it := range items {
		c, verr := CleanQueueInput(it)
		if verr != nil {
			skipped = append(skipped, fmt.Sprintf("%s (%s)", it.Term, verr))
			continue
		}
		id, err := st.QueueWord(ctx, c)
		if errors.Is(err, store.ErrDuplicate) {
			skipped = append(skipped, c.Term+" (تکراری)")
			continue
		} else if err != nil {
			return added, skipped, err
		}
		if publishNow {
			if err := st.PublishQueued(ctx, id); err != nil {
				return added, skipped, err
			}
		}
		added++
	}
	return added, skipped, nil
}

func (s *Server) perDay(ctx context.Context) int {
	if v, ok, err := s.st.Setting(ctx, settingPerDay); err == nil && ok {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 && n <= maxPerDay {
			return n
		}
	}
	return s.cfg.PublishPerDay
}

// nextPublish is when the next queued word is due, spread evenly over the day.
func (s *Server) nextPublish(ctx context.Context) (time.Time, int) {
	n := s.perDay(ctx)
	if n <= 0 {
		return time.Time{}, n
	}
	last, _ := s.st.SettingTime(ctx, settingLastPublish)
	return last.Add(24 * time.Hour / time.Duration(n)), n
}

// RunPublisher publishes queued words, PUBLISH_PER_DAY (or the admin's
// setting) per day at even intervals. A count of 0 pauses it.
func (s *Server) RunPublisher(ctx context.Context) {
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		if due, n := s.nextPublish(ctx); n > 0 && !time.Now().Before(due) {
			id, ok, err := s.st.PublishNext(ctx)
			switch {
			case err != nil:
				slog.Error("publish", "err", err)
			case ok:
				slog.Info("published queued word", "id", id)
				s.st.SetSetting(ctx, settingLastPublish, time.Now().UTC().Format(time.RFC3339Nano))
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func (s *Server) handleAdminQueue(w http.ResponseWriter, r *http.Request) {
	words, err := s.st.ListQueue(r.Context())
	if err != nil {
		s.internal(w, err)
		return
	}
	due, n := s.nextPublish(r.Context())
	var next *time.Time
	if n > 0 && len(words) > 0 {
		if due.Before(time.Now()) {
			due = time.Now()
		}
		next = &due
	}
	writeJSON(w, 200, map[string]any{"words": words, "perDay": n, "defaultPerDay": s.cfg.PublishPerDay, "nextAt": next})
}

func (s *Server) handleAdminQueueSettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		PerDay int `json:"perDay"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if req.PerDay < 0 || req.PerDay > maxPerDay {
		writeErr(w, 400, fmt.Sprintf("عددی بین ۰ تا %d", maxPerDay))
		return
	}
	err := s.st.SetSetting(r.Context(), settingPerDay, strconv.Itoa(req.PerDay))
	if err == nil {
		s.audit(r, "queue.pace", "", 0, strconv.Itoa(req.PerDay))
	}
	s.done(w, err)
}

func (s *Server) handleAdminQueueAdd(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Words []store.QueueInput `json:"words"`
	}
	if !readJSONMax(w, r, &req, 1<<20) {
		return
	}
	if len(req.Words) == 0 || len(req.Words) > 500 {
		writeErr(w, 400, "بین ۱ تا ۵۰۰ واژه")
		return
	}
	added, skipped, err := ImportQueue(r.Context(), s.st, req.Words, false)
	if err != nil {
		s.internal(w, err)
		return
	}
	if added > 0 {
		s.audit(r, "queue.add", "", 0, strconv.Itoa(added))
	}
	writeJSON(w, 200, map[string]any{"added": added, "skipped": skipped})
}

func (s *Server) handleAdminQueueAction(name string, action func(context.Context, int64) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(r)
		if !ok {
			writeErr(w, 404, "پیدا نشد")
			return
		}
		err := action(r.Context(), id)
		if err == nil {
			s.audit(r, name, "word", id, "")
		}
		s.done(w, err)
	}
}
