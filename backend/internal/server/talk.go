package server

import (
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strings"

	"github.com/ghandeparsi/api/internal/store"
)

// Discussion about a word, and poems, quotes and usage notes attached to it.
// Authors edit and delete their own; staff with talk.moderate can do both on
// anything, and every staff action is logged.

func snippet(s string) string {
	s = strings.ReplaceAll(s, "\n", " ")
	if r := []rune(s); len(r) > 80 {
		return string(r[:80]) + "…"
	}
	return s
}

func (s *Server) talkErr(w http.ResponseWriter, err error) {
	if errors.Is(err, store.ErrForbidden) {
		writeErr(w, 403, "فقط نویسنده می‌تواند این را عوض کند")
		return
	}
	s.done(w, err)
}

// ---- comments ----

func (s *Server) handleComments(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	// Same visibility as the word itself.
	word, err := s.st.GetWord(r.Context(), id, viewerID(r), currentUser(r).Can("words.moderate") || currentUser(r).Can("reports.manage"))
	if err != nil {
		s.done(w, err)
		return
	}
	if word.Adult && !seesAdult(r) {
		writeErr(w, 403, "این واژه ۱۸+ است")
		return
	}
	list, err := s.st.Comments(r.Context(), id, viewerID(r))
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"comments": list})
}

func commentBody(w http.ResponseWriter, raw string) (string, bool) {
	body := cleanParagraph(raw)
	if n := runeLen(body); n < 1 || n > 2000 {
		writeErr(w, 400, "متن باید بین ۱ تا ۲۰۰۰ نویسه باشد")
		return "", false
	}
	return body, true
}

func (s *Server) handleCreateComment(w http.ResponseWriter, r *http.Request) {
	wordID, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Body     string `json:"body"`
		ParentID *int64 `json:"parentId"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	body, ok := commentBody(w, req.Body)
	if !ok {
		return
	}
	id, err := s.st.CreateComment(r.Context(), currentUser(r).ID, wordID, req.ParentID, body)
	if err != nil {
		s.done(w, err)
		return
	}
	if err := s.st.OnNewComment(r.Context(), wordID, id, currentUser(r).ID, req.ParentID, snippet(body)); err != nil {
		slog.Error("comment notifications", "err", err)
	}
	writeJSON(w, 201, map[string]int64{"id": id})
}

func (s *Server) handleEditComment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Body string `json:"body"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	body, ok := commentBody(w, req.Body)
	if !ok {
		return
	}
	u := currentUser(r)
	staff := u.Can("talk.moderate")
	err := s.st.EditComment(r.Context(), id, u.ID, false, body)
	if errors.Is(err, store.ErrForbidden) && staff {
		if err = s.st.EditComment(r.Context(), id, u.ID, true, body); err == nil {
			s.audit(r, "comment.edit", "comment", id, snippet(body))
		}
	}
	s.talkErr(w, err)
}

func (s *Server) handleDeleteComment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	u := currentUser(r)
	err := s.st.DeleteComment(r.Context(), id, u.ID, false)
	if errors.Is(err, store.ErrForbidden) && u.Can("talk.moderate") {
		if err = s.st.DeleteComment(r.Context(), id, u.ID, true); err == nil {
			s.audit(r, "comment.delete", "comment", id, "")
		}
	}
	s.talkErr(w, err)
}

// ---- notes ----

type noteReq struct {
	Kind   string `json:"kind"`
	Body   string `json:"body"`
	Source string `json:"source"`
	URL    string `json:"url"`
}

// CleanNoteURL accepts only plain http(s) addresses; "" means invalid.
func CleanNoteURL(raw string) string {
	raw = strings.TrimSpace(raw)
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil || len(raw) > 500 {
		return ""
	}
	return u.String()
}

func readNote(w http.ResponseWriter, r *http.Request) (n noteReq, ok bool) {
	var req noteReq
	if !readJSON(w, r, &req) {
		return
	}
	n = noteReq{Kind: req.Kind, Body: cleanParagraph(req.Body), Source: cleanText(req.Source)}
	if !store.NoteKinds[n.Kind] {
		writeErr(w, 400, "نوع را انتخاب کن")
		return
	}
	if n.Kind == "link" {
		if n.URL = CleanNoteURL(req.URL); n.URL == "" {
			writeErr(w, 400, "نشانی پیوند درست نیست (باید با https:// شروع شود)")
			return
		}
	}
	if c := runeLen(n.Body); c < 1 || c > 600 {
		writeErr(w, 400, "متن باید بین ۱ تا ۶۰۰ نویسه باشد")
		return
	}
	if strings.Count(n.Body, "\n") > 8 {
		writeErr(w, 400, "حداکثر ۸ سطر")
		return
	}
	if runeLen(n.Source) > 120 {
		writeErr(w, 400, "منبع حداکثر ۱۲۰ نویسه است")
		return
	}
	return n, true
}

func (s *Server) handleCreateNote(w http.ResponseWriter, r *http.Request) {
	wordID, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	n, ok := readNote(w, r)
	if !ok {
		return
	}
	id, err := s.st.CreateNote(r.Context(), currentUser(r).ID, wordID, n.Kind, n.Body, n.Source, n.URL)
	if err != nil {
		s.done(w, err)
		return
	}
	if err := s.st.OnNewNote(r.Context(), wordID, currentUser(r).ID, snippet(n.Body)); err != nil {
		slog.Error("note notifications", "err", err)
	}
	writeJSON(w, 201, map[string]int64{"id": id})
}

func (s *Server) handleEditNote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	n, ok := readNote(w, r)
	if !ok {
		return
	}
	u := currentUser(r)
	err := s.st.EditNote(r.Context(), id, u.ID, false, n.Kind, n.Body, n.Source, n.URL)
	if errors.Is(err, store.ErrForbidden) && u.Can("talk.moderate") {
		if err = s.st.EditNote(r.Context(), id, u.ID, true, n.Kind, n.Body, n.Source, n.URL); err == nil {
			s.audit(r, "note.edit", "note", id, snippet(n.Body))
		}
	}
	s.talkErr(w, err)
}

func (s *Server) handleDeleteNote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	u := currentUser(r)
	err := s.st.DeleteNote(r.Context(), id, u.ID, false)
	if errors.Is(err, store.ErrForbidden) && u.Can("talk.moderate") {
		if err = s.st.DeleteNote(r.Context(), id, u.ID, true); err == nil {
			s.audit(r, "note.delete", "note", id, "")
		}
	}
	s.talkErr(w, err)
}

// handleTalkVote: PUT adds the viewer's up-vote, DELETE takes it back.
func (s *Server) handleTalkVote(note, on bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(r)
		if !ok {
			writeErr(w, 404, "پیدا نشد")
			return
		}
		vote := s.st.VoteComment
		if note {
			vote = s.st.VoteNote
		}
		n, err := vote(r.Context(), currentUser(r).ID, id, on)
		if err != nil {
			s.done(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"up": n, "myVote": on})
	}
}
