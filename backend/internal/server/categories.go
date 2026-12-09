package server

import (
	"errors"
	"net/http"
	"regexp"
	"strings"

	"github.com/ghandeparsi/api/internal/store"
)

var slugRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,29}$`)

func (s *Server) handleCategories(w http.ResponseWriter, r *http.Request) {
	cats, err := s.st.Categories(r.Context(), seesAdult(r))
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"categories": cats})
}

// readCategory validates the body of a create or rename.
func readCategory(w http.ResponseWriter, r *http.Request) (slug, name string, ok bool) {
	var req struct {
		Slug string `json:"slug"`
		Name string `json:"name"`
	}
	if !readJSON(w, r, &req) {
		return "", "", false
	}
	slug = strings.ToLower(strings.TrimSpace(req.Slug))
	name = cleanText(req.Name)
	if !slugRe.MatchString(slug) {
		writeErr(w, 400, "نشانی دسته فقط حرف کوچک لاتین، عدد و خط تیره (تا ۳۰ نویسه)")
		return "", "", false
	}
	if name == "" || runeLen(name) > 40 {
		writeErr(w, 400, "نام دسته باید ۱ تا ۴۰ نویسه باشد")
		return "", "", false
	}
	return slug, name, true
}

func (s *Server) handleAdminCreateCategory(w http.ResponseWriter, r *http.Request) {
	slug, name, ok := readCategory(w, r)
	if !ok {
		return
	}
	id, err := s.st.CreateCategory(r.Context(), slug, name)
	if errors.Is(err, store.ErrDuplicate) {
		writeErr(w, 409, "این نشانی برای دسته‌ی دیگری است")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	s.audit(r, "category.create", "category", id, name)
	writeJSON(w, 201, map[string]any{"id": id})
}

func (s *Server) handleAdminUpdateCategory(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	slug, name, ok := readCategory(w, r)
	if !ok {
		return
	}
	err := s.st.UpdateCategory(r.Context(), id, slug, name)
	if errors.Is(err, store.ErrDuplicate) {
		writeErr(w, 409, "این نشانی برای دسته‌ی دیگری است")
		return
	}
	if err == nil {
		s.audit(r, "category.edit", "category", id, name)
	}
	s.done(w, err)
}

func (s *Server) handleAdminDeleteCategory(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	err := s.st.DeleteCategory(r.Context(), id)
	if err == nil {
		s.audit(r, "category.delete", "category", id, "")
	}
	s.done(w, err)
}

// handleAdminWordCategories replaces the categories of one word.
func (s *Server) handleAdminWordCategories(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		IDs []int64 `json:"ids"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if len(req.IDs) > 20 {
		writeErr(w, 400, "دسته‌ها زیادند")
		return
	}
	if req.IDs == nil {
		req.IDs = []int64{}
	}
	err := s.st.SetWordCategories(r.Context(), id, req.IDs)
	if err == nil {
		s.audit(r, "word.categories", "word", id, "")
	}
	s.done(w, err)
}
