package server

import (
	"net/http"
	"strconv"

	"github.com/ghandeparsi/api/internal/store"
)

func (s *Server) handleAdminOverview(w http.ResponseWriter, r *http.Request) {
	o, err := s.st.Overview(r.Context())
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, o)
}

func (s *Server) handleAdminReports(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status != "open" && status != "resolved" && status != "dismissed" {
		status = ""
	}
	reports, err := s.st.ListReports(r.Context(), status, 200)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"reports": reports})
}

func (s *Server) handleAdminResolveReport(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Action string `json:"action"` // "dismiss" | "hide"
	}
	if !readJSON(w, r, &req) {
		return
	}
	var err error
	switch req.Action {
	case "dismiss":
		err = s.st.ResolveReport(r.Context(), id, currentUser(r).ID, "dismissed", false)
	case "hide":
		err = s.st.ResolveReport(r.Context(), id, currentUser(r).ID, "resolved", true)
	case "remove_suggestion":
		if !currentUser(r).Can("suggestions.moderate") {
			writeErr(w, 403, "برای پاک‌کردن پیشنهاد دسترسی نداری")
			return
		}
		err = s.st.ResolveByDeletingSuggestion(r.Context(), id, currentUser(r).ID)
	case "remove_talk":
		if !currentUser(r).Can("talk.moderate") {
			writeErr(w, 403, "برای پاک‌کردن گفت‌وگو و شعر دسترسی نداری")
			return
		}
		_, err = s.st.ResolveByRemoving(r.Context(), id, currentUser(r).ID)
	default:
		writeErr(w, 400, "کار نامعتبر")
		return
	}
	if err == nil {
		s.audit(r, "report."+req.Action, "report", id, "")
	}
	s.done(w, err)
}

func (s *Server) handleAdminUsers(w http.ResponseWriter, r *http.Request) {
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	filter := r.URL.Query().Get("filter")
	if filter != "staff" && filter != "blocked" && filter != "flagged" {
		filter = ""
	}
	users, err := s.st.ListUsers(r.Context(), cleanText(r.URL.Query().Get("q")), filter, 50, max(0, offset))
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"users": users})
}

func (s *Server) handleAdminBlock(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Blocked bool `json:"blocked"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if !s.canTouchUser(w, r, id) {
		return
	}
	err := s.st.SetBlocked(r.Context(), id, req.Blocked)
	if err == nil {
		s.audit(r, map[bool]string{true: "user.block", false: "user.unblock"}[req.Blocked], "user", id, "")
	}
	s.done(w, err)
}

func (s *Server) handleAdminWords(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	offset, _ := strconv.Atoi(q.Get("offset"))
	words, err := s.st.ListWords(r.Context(), store.ListOpts{Sort: "new", Query: cleanText(q.Get("q")), Limit: 50, Offset: max(0, offset), IncludeHidden: true, ShowAdult: true})
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"words": words})
}

func (s *Server) handleAdminHideWord(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Hidden bool `json:"hidden"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	err := s.st.SetWordHidden(r.Context(), id, req.Hidden)
	if err == nil {
		s.audit(r, map[bool]string{true: "word.hide", false: "word.show"}[req.Hidden], "word", id, "")
	}
	s.done(w, err)
}

func (s *Server) handleAdminDeleteSuggestion(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	err := s.st.DeleteSuggestion(r.Context(), id)
	if err == nil {
		s.audit(r, "suggestion.delete", "suggestion", id, "")
	}
	s.done(w, err)
}

func (s *Server) handleAdminMessages(w http.ResponseWriter, r *http.Request) {
	msgs, err := s.st.ListContactMessages(r.Context(), 200)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"messages": msgs})
}

func (s *Server) handleAdminReadMessage(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Read bool `json:"read"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	s.done(w, s.st.MarkMessageRead(r.Context(), id, req.Read))
}

// done writes 204, 404 or 500 for a store call with no result.
func (s *Server) done(w http.ResponseWriter, err error) {
	switch {
	case err == nil:
		w.WriteHeader(204)
	case isNotFound(err):
		writeErr(w, 404, "پیدا نشد")
	default:
		s.internal(w, err)
	}
}

// handleAdminFlagUser marks or unmarks an account as suspicious, with a reason.
func (s *Server) handleAdminFlagUser(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Flagged bool   `json:"flagged"`
		Note    string `json:"note"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	note := cleanText(req.Note)
	if runeLen(note) > 200 {
		writeErr(w, 400, "دلیل حداکثر ۲۰۰ نویسه است")
		return
	}
	if !s.canTouchUser(w, r, id) {
		return
	}
	err := s.st.SetUserFlag(r.Context(), id, req.Flagged, note)
	if err == nil {
		s.audit(r, map[bool]string{true: "user.flag", false: "user.unflag"}[req.Flagged], "user", id, note)
	}
	s.done(w, err)
}
