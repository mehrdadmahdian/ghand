package server

import (
	"errors"
	"net/http"

	"github.com/ghandeparsi/api/internal/store"
)

// Senses are managed by the word's author and by staff with words.moderate.

type senseReq struct {
	Label     string `json:"label"`
	Context   string `json:"context"`
	MainLabel string `json:"mainLabel"` // names the main sense when adding the second one
}

func (req *senseReq) clean(w http.ResponseWriter, needLabel bool) bool {
	req.Label, req.Context, req.MainLabel = cleanText(req.Label), cleanParagraph(req.Context), cleanText(req.MainLabel)
	if n := runeLen(req.Label); (needLabel && n < 1) || n > 40 || runeLen(req.MainLabel) > 40 {
		writeErr(w, 400, "برچسب معنی باید بین ۱ تا ۴۰ نویسه باشد")
		return false
	}
	if runeLen(req.Context) > 500 {
		writeErr(w, 400, "جمله‌ی نمونه حداکثر ۵۰۰ نویسه است")
		return false
	}
	return true
}

func (s *Server) senseErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrDuplicate):
		writeErr(w, 409, "این واژه معنایی با همین برچسب دارد")
	case errors.Is(err, store.ErrLocked):
		writeErr(w, 409, "این معنی رأی گرفته و پاک نمی‌شود")
	case isNotFound(err):
		writeErr(w, 404, "پیدا نشد")
	default:
		s.internal(w, err)
	}
}

func (s *Server) handleAddSense(w http.ResponseWriter, r *http.Request) {
	wordID, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	me := currentUser(r)
	owner, err := s.st.WordOwner(r.Context(), wordID)
	if err != nil {
		s.senseErr(w, err)
		return
	}
	if owner != me.ID && !me.Can("words.moderate") {
		writeErr(w, 403, "فقط نویسنده‌ی واژه می‌تواند معنی تازه اضافه کند")
		return
	}
	var req senseReq
	if !readJSON(w, r, &req) || !req.clean(w, true) {
		return
	}
	id, err := s.st.AddSense(r.Context(), wordID, me.ID, req.Label, req.Context, req.MainLabel)
	if err != nil {
		s.senseErr(w, err)
		return
	}
	if owner != me.ID {
		s.audit(r, "sense.add", "word", wordID, req.Label)
	}
	writeJSON(w, 201, map[string]int64{"id": id})
}

// senseAccess loads a sense and checks the viewer may change it.
func (s *Server) senseAccess(w http.ResponseWriter, r *http.Request) (senseID, wordID int64, main, staff, ok bool) {
	senseID, ok = pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	me := currentUser(r)
	wordID, owner, main, err := s.st.SenseWord(r.Context(), senseID)
	if err != nil {
		s.senseErr(w, err)
		return 0, 0, false, false, false
	}
	isOwner := owner != nil && *owner == me.ID
	staff = !isOwner && me.Can("words.moderate")
	if !isOwner && !staff {
		writeErr(w, 403, "فقط نویسنده‌ی واژه می‌تواند معنی‌ها را عوض کند")
		return 0, 0, false, false, false
	}
	return senseID, wordID, main, staff, true
}

func (s *Server) handleEditSense(w http.ResponseWriter, r *http.Request) {
	senseID, wordID, main, staff, ok := s.senseAccess(w, r)
	if !ok {
		return
	}
	var req senseReq
	if !readJSON(w, r, &req) || !req.clean(w, !main) {
		return
	}
	if main {
		req.Context = "" // the main sense's sentence is the word's own
	}
	if err := s.st.EditSense(r.Context(), senseID, req.Label, req.Context); err != nil {
		s.senseErr(w, err)
		return
	}
	if staff {
		s.audit(r, "sense.edit", "word", wordID, req.Label)
	}
	w.WriteHeader(204)
}

func (s *Server) handleDeleteSense(w http.ResponseWriter, r *http.Request) {
	senseID, wordID, main, staff, ok := s.senseAccess(w, r)
	if !ok {
		return
	}
	if main {
		writeErr(w, 400, "معنی اصلی واژه پاک نمی‌شود")
		return
	}
	if err := s.st.DeleteSense(r.Context(), senseID, staff); err != nil {
		s.senseErr(w, err)
		return
	}
	if staff {
		s.audit(r, "sense.delete", "word", wordID, "")
	}
	w.WriteHeader(204)
}
