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
	default:
		writeErr(w, 400, "کار نامعتبر")
		return
	}
	s.done(w, err)
}

func (s *Server) handleAdminUsers(w http.ResponseWriter, r *http.Request) {
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	users, err := s.st.ListUsers(r.Context(), cleanText(r.URL.Query().Get("q")), 50, max(0, offset))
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
	if id == currentUser(r).ID {
		writeErr(w, 400, "نمی‌توانی خودت را مسدود کنی")
		return
	}
	s.done(w, s.st.SetBlocked(r.Context(), id, req.Blocked))
}

func (s *Server) handleAdminWords(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	offset, _ := strconv.Atoi(q.Get("offset"))
	words, err := s.st.ListWords(r.Context(), store.ListOpts{Sort: "new", Query: cleanText(q.Get("q")), Limit: 50, Offset: max(0, offset), IncludeHidden: true})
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
	s.done(w, s.st.SetWordHidden(r.Context(), id, req.Hidden))
}

func (s *Server) handleAdminDeleteSuggestion(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	s.done(w, s.st.DeleteSuggestion(r.Context(), id))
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
