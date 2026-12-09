package server

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/ghandeparsi/api/internal/store"
)

// handleSimilarWords feeds the new-word form: words already on the site that
// look like what is being typed.
func (s *Server) handleSimilarWords(w http.ResponseWriter, r *http.Request) {
	q := cleanText(r.URL.Query().Get("q"))
	if runeLen(q) > 60 {
		q = string([]rune(q)[:60])
	}
	if q == "" {
		writeJSON(w, 200, map[string]any{"words": []store.WordHit{}})
		return
	}
	hits, err := s.st.SimilarWords(r.Context(), q, 8, seesAdult(r))
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"words": hits})
}

// handleNearWords answers "did you mean" for a search that found nothing.
func (s *Server) handleNearWords(w http.ResponseWriter, r *http.Request) {
	q := cleanText(r.URL.Query().Get("q"))
	if runeLen(q) > 60 {
		q = string([]rune(q)[:60])
	}
	if q == "" {
		writeJSON(w, 200, map[string]any{"words": []store.WordHit{}})
		return
	}
	hits, err := s.st.NearWords(r.Context(), q, 5, seesAdult(r))
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"words": hits})
}

// holdDuplicate is called before a new word is created. When the term is
// already on the site (spelling differences folded), the submission is kept
// for staff instead of published, and the reply says so. Returns true when
// it handled the request.
func (s *Server) holdDuplicate(w http.ResponseWriter, r *http.Request, in store.DupeInput) bool {
	existing, err := s.st.SameWord(r.Context(), in.Term)
	if err != nil {
		s.internal(w, err)
		return true
	}
	if existing == 0 {
		return false
	}
	in.WordID = existing
	if _, err := s.st.CreateDupe(r.Context(), in); err != nil {
		s.internal(w, err)
		return true
	}
	resp := map[string]any{"review": true}
	// Point to the existing word only if people can see it.
	if word, err := s.st.GetWord(r.Context(), existing, 0, false); err == nil && (!word.Adult || seesAdult(r)) {
		resp["wordId"] = word.ID
		resp["wordTerm"] = word.Term
	}
	writeJSON(w, 202, resp)
	return true
}

func (s *Server) handleAdminDupes(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status != "done" {
		status = "pending"
	}
	list, err := s.st.ListDupes(r.Context(), status, 200)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"dupes": list})
}

func (s *Server) handleAdminMergeDupe(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	d, err := s.st.MergeDupe(r.Context(), id, currentUser(r).ID)
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, 404, "این مورد پیدا نشد یا قبلاً بررسی شده")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	s.audit(r, "dupe.merge", "word", d.WordID, fmt.Sprintf("«%s» · %s پیشنهاد افزوده شد", d.Term, faDigits(d.Added)))
	writeJSON(w, 200, map[string]any{"wordId": d.WordID, "added": d.Added})
}

func (s *Server) handleAdminAddDupe(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Term   string `json:"term"`
		Reason string `json:"reason"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	term, reason := cleanText(req.Term), cleanParagraph(req.Reason)
	if runeLen(term) > 60 {
		writeErr(w, 400, "واژه باید بین ۱ تا ۶۰ نویسه باشد")
		return
	}
	if n := runeLen(reason); n < 2 || n > 300 {
		writeErr(w, 400, "دلیل جدا بودن را بنویس (حداکثر ۳۰۰ نویسه)")
		return
	}
	d, err := s.st.AddDupe(r.Context(), id, currentUser(r).ID, term, reason)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeErr(w, 404, "این مورد پیدا نشد یا قبلاً بررسی شده")
		return
	case errors.Is(err, store.ErrDuplicate):
		writeErr(w, 409, "واژه‌ای با همین نوشتار هست؛ نوشتارش را کمی فرق بده، نمونه: «کراش (در ورزش)»")
		return
	case err != nil:
		s.internal(w, err)
		return
	}
	s.audit(r, "dupe.add", "word", d.WordID, fmt.Sprintf("«%s» · %s", d.Term, reason))
	writeJSON(w, 200, map[string]any{"wordId": d.WordID})
}
