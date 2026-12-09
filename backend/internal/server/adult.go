package server

import (
	"net/http"
	"time"

	"github.com/ghandeparsi/api/internal/store"
)

// «۱۸+»: some words, or single suggestions, stay on the site but are shown
// only to people who said they are 18 or older. This is the visitor's own
// statement (a cookie for guests, a flag on the account for members); it is
// not age verification.

const adultCookie = "gp_adult"

// adultOK reports whether the visitor said they are 18 or older.
func adultOK(r *http.Request) bool {
	if u := currentUser(r); u != nil && u.AdultOK {
		return true
	}
	c, err := r.Cookie(adultCookie)
	return err == nil && c.Value == "1"
}

// seesAdult: the visitor confirmed, or is staff who moderate words.
func seesAdult(r *http.Request) bool {
	u := currentUser(r)
	return adultOK(r) || u.Can("words.moderate") || u.Can("reports.manage")
}

// gateWord answers with a bare notice instead of an 18+ word for visitors who
// have not confirmed. It reports whether it did.
func gateWord(w http.ResponseWriter, r *http.Request, word *store.Word) bool {
	if !word.Adult || seesAdult(r) {
		return false
	}
	writeJSON(w, 200, map[string]any{"id": word.ID, "adult": true, "gated": true})
	return true
}

// hideAdultSuggestions leaves 18+ suggestions out of a word, and counts them.
// Used for visitors who have not confirmed, and always for link previews.
func (s *Server) hideAdultSuggestions(r *http.Request, word *store.Word) {
	kept := word.Suggestions[:0]
	for _, sg := range word.Suggestions {
		if sg.Adult {
			word.AdultHidden++
			continue
		}
		kept = append(kept, sg)
	}
	word.Suggestions = kept
	if word.AdultHidden > 0 {
		words := []store.Word{*word}
		if err := s.st.StripAdultTops(r.Context(), words); err == nil {
			word.Top, word.Tops = words[0].Top, words[0].Tops
		}
	}
}

// PUT /api/adult {"value": true|false}: the visitor says they are 18 or older,
// or takes it back. Works for guests (cookie) and members (also saved on the account).
func (s *Server) handleSetAdult(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Value bool `json:"value"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if u := currentUser(r); u != nil {
		if err := s.st.SetAdultOK(r.Context(), u.ID, req.Value); err != nil {
			s.internal(w, err)
			return
		}
	}
	c := &http.Cookie{Name: adultCookie, Value: "1", Path: "/", Expires: time.Now().AddDate(1, 0, 0),
		Secure: s.cfg.SecureCookies, SameSite: http.SameSiteLaxMode}
	if !req.Value {
		c.Value, c.Expires, c.MaxAge = "", time.Time{}, -1
	}
	http.SetCookie(w, c)
	writeJSON(w, 200, map[string]bool{"adultOk": req.Value})
}

// PUT /api/admin/words/{id}/adult {"value": bool}
func (s *Server) handleAdminWordAdult(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	var req struct {
		Value bool `json:"value"`
	}
	if !ok || !readJSON(w, r, &req) {
		if !ok {
			writeErr(w, 404, "پیدا نشد")
		}
		return
	}
	err := s.st.SetWordAdult(r.Context(), id, req.Value)
	if err == nil {
		s.audit(r, "word.adult", "word", id, onOff(req.Value))
	}
	s.done(w, err)
}

// PUT /api/admin/suggestions/{id}/adult {"value": bool}
func (s *Server) handleAdminSuggestionAdult(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	var req struct {
		Value bool `json:"value"`
	}
	if !ok || !readJSON(w, r, &req) {
		if !ok {
			writeErr(w, 404, "پیدا نشد")
		}
		return
	}
	_, err := s.st.SetSuggestionAdult(r.Context(), id, req.Value)
	if err == nil {
		s.audit(r, "suggestion.adult", "suggestion", id, onOff(req.Value))
	}
	s.done(w, err)
}

func onOff(v bool) string {
	if v {
		return "on"
	}
	return "off"
}
