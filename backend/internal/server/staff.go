package server

import (
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"

	"github.com/ghandeparsi/api/internal/store"
)

// audit writes one line to the staff action log.
func (s *Server) audit(r *http.Request, action, targetType string, targetID int64, detail string) {
	s.st.Log(r.Context(), currentUser(r).ID, action, targetType, targetID, detail)
}

// canTouchUser guards actions on another person's account: nobody acts on
// themselves or on the super admin, and only the super admin acts on staff.
func (s *Server) canTouchUser(w http.ResponseWriter, r *http.Request, id int64) bool {
	me := currentUser(r)
	if id == me.ID {
		writeErr(w, 400, "این کار روی حساب خودت انجام نمی‌شود")
		return false
	}
	target, err := s.st.UserByID(r.Context(), id)
	if err != nil {
		writeErr(w, 404, "پیدا نشد")
		return false
	}
	if target.IsAdmin() || (target.RoleID != nil && !me.IsAdmin()) {
		writeErr(w, 403, "این کار روی حساب مدیرها فقط از دست مدیر اصلی برمی‌آید")
		return false
	}
	return true
}

func (s *Server) userAction(name string, fn func(r *http.Request, id int64) (string, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(r)
		if !ok {
			writeErr(w, 404, "پیدا نشد")
			return
		}
		if !s.canTouchUser(w, r, id) {
			return
		}
		detail, err := fn(r, id)
		if err == nil {
			s.audit(r, name, "user", id, detail)
		}
		s.done(w, err)
	}
}

func (s *Server) handleAdminSignOut(w http.ResponseWriter, r *http.Request) {
	s.userAction("user.signout", func(r *http.Request, id int64) (string, error) {
		return "", s.st.SignOutEverywhere(r.Context(), id)
	})(w, r)
}

func (s *Server) handleAdminWipeVotes(w http.ResponseWriter, r *http.Request) {
	s.userAction("user.wipe_votes", func(r *http.Request, id int64) (string, error) {
		n, err := s.st.WipeVotes(r.Context(), id)
		return strconv.FormatInt(n, 10), err
	})(w, r)
}

func (s *Server) handleAdminDeleteContent(w http.ResponseWriter, r *http.Request) {
	s.userAction("user.delete_content", func(r *http.Request, id int64) (string, error) {
		n, err := s.st.DeleteUserContent(r.Context(), id)
		return strconv.FormatInt(n, 10), err
	})(w, r)
}

func (s *Server) handleAdminDeleteUser(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	if !s.canTouchUser(w, r, id) {
		return
	}
	u, _ := s.st.UserByID(r.Context(), id)
	err := s.st.DeleteUser(r.Context(), id)
	if err == nil {
		s.audit(r, "user.delete", "user", id, "@"+u.Username)
	}
	s.done(w, err)
}

func (s *Server) handleAdminEditUser(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		DisplayName string `json:"displayName"`
		Bio         string `json:"bio"`
		ClearAvatar bool   `json:"clearAvatar"`
	}
	if !readJSON(w, r, &req) || !s.canTouchUser(w, r, id) {
		return
	}
	name, bio := cleanText(req.DisplayName), cleanParagraph(req.Bio)
	if n := runeLen(name); n < 2 || n > 40 {
		writeErr(w, 400, "نام باید بین ۲ تا ۴۰ نویسه باشد")
		return
	}
	if runeLen(bio) > 300 {
		writeErr(w, 400, "معرفی حداکثر ۳۰۰ نویسه است")
		return
	}
	err := s.st.AdminUpdateProfile(r.Context(), id, name, bio, req.ClearAvatar)
	if err == nil {
		s.audit(r, "user.edit", "user", id, name)
	}
	s.done(w, err)
}

// ---- words & suggestions ----

func (s *Server) handleAdminEditWord(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Term    string `json:"term"`
		Context string `json:"context"`
		Kind    string `json:"kind"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	in, err := CleanQueueInput(store.QueueInput{Term: req.Term, Context: req.Context, Kind: req.Kind})
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	err = s.st.UpdateWord(r.Context(), id, in.Term, in.Context, in.Kind)
	if errors.Is(err, store.ErrDuplicate) {
		writeErr(w, 409, "این واژه از قبل هست")
		return
	}
	if err == nil {
		s.audit(r, "word.edit", "word", id, in.Term)
	}
	s.done(w, err)
}

func (s *Server) handleAdminDeleteWord(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	term := ""
	if wd, err := s.st.GetWord(r.Context(), id, 0, true); err == nil {
		term = wd.Term
	}
	err := s.st.DeleteWord(r.Context(), id)
	if err == nil {
		s.audit(r, "word.delete", "word", id, term)
	}
	s.done(w, err)
}

func (s *Server) handleAdminEditSuggestion(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Text     *string `json:"text"`
		Note     *string `json:"note"`
		Official *bool   `json:"official"`
		Example  *string `json:"example"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if req.Text != nil {
		text, note := cleanText(*req.Text), ""
		if req.Note != nil {
			note = cleanText(*req.Note)
		}
		if n := runeLen(text); n < 1 || n > 60 || runeLen(note) > 200 {
			writeErr(w, 400, "پیشنهاد باید بین ۱ تا ۶۰ نویسه باشد")
			return
		}
		var example *string
		if req.Example != nil {
			e := cleanText(*req.Example)
			if runeLen(e) > 300 {
				writeErr(w, 400, "جمله‌ی نمونه حداکثر ۳۰۰ نویسه است")
				return
			}
			example = &e
		}
		err := s.st.UpdateSuggestion(r.Context(), id, text, note, example)
		if errors.Is(err, store.ErrDuplicate) {
			writeErr(w, 409, "این پیشنهاد از قبل هست")
			return
		}
		if err != nil {
			s.done(w, err)
			return
		}
		s.audit(r, "suggestion.edit", "suggestion", id, text)
	}
	if req.Official != nil {
		if err := s.st.SetSuggestionOfficial(r.Context(), id, *req.Official); err != nil {
			s.done(w, err)
			return
		}
		s.audit(r, map[bool]string{true: "suggestion.official", false: "suggestion.unofficial"}[*req.Official], "suggestion", id, "")
	}
	w.WriteHeader(204)
}

// ---- roles (super admin) ----

func (s *Server) handleAdminRoles(w http.ResponseWriter, r *http.Request) {
	roles, err := s.st.ListRoles(r.Context())
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"roles": roles, "permissions": store.Permissions})
}

type roleReq struct {
	Name        string   `json:"name"`
	Permissions []string `json:"permissions"`
}

func cleanRole(w http.ResponseWriter, r *http.Request) (string, []string, bool) {
	var req roleReq
	if !readJSON(w, r, &req) {
		return "", nil, false
	}
	name := cleanText(req.Name)
	if n := runeLen(name); n < 2 || n > 40 {
		writeErr(w, 400, "نام نقش باید بین ۲ تا ۴۰ نویسه باشد")
		return "", nil, false
	}
	seen := map[string]bool{}
	perms := []string{}
	for _, p := range req.Permissions {
		if !store.ValidPermission(p) {
			writeErr(w, 400, "دسترسی نامعتبر: "+p)
			return "", nil, false
		}
		if !seen[p] {
			seen[p] = true
			perms = append(perms, p)
		}
	}
	return name, perms, true
}

func (s *Server) handleAdminCreateRole(w http.ResponseWriter, r *http.Request) {
	name, perms, ok := cleanRole(w, r)
	if !ok {
		return
	}
	id, err := s.st.CreateRole(r.Context(), name, perms)
	if errors.Is(err, store.ErrDuplicate) {
		writeErr(w, 409, "نقشی با این نام هست")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	s.audit(r, "role.create", "role", id, fmt.Sprintf("%s %v", name, perms))
	writeJSON(w, 201, map[string]int64{"id": id})
}

func (s *Server) handleAdminUpdateRole(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	name, perms, ok := cleanRole(w, r)
	if !ok {
		return
	}
	err := s.st.UpdateRole(r.Context(), id, name, perms)
	if errors.Is(err, store.ErrDuplicate) {
		writeErr(w, 409, "نقشی با این نام هست")
		return
	}
	if err == nil {
		s.audit(r, "role.update", "role", id, fmt.Sprintf("%s %v", name, perms))
	}
	s.done(w, err)
}

func (s *Server) handleAdminDeleteRole(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	err := s.st.DeleteRole(r.Context(), id)
	if err == nil {
		s.audit(r, "role.delete", "role", id, "")
	}
	s.done(w, err)
}

func (s *Server) handleAdminAssignRole(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		RoleID *int64 `json:"roleId"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if id == currentUser(r).ID {
		writeErr(w, 400, "این کار روی حساب خودت انجام نمی‌شود")
		return
	}
	err := s.st.AssignRole(r.Context(), id, req.RoleID)
	if err == nil {
		detail := "کاربر عادی"
		if req.RoleID != nil {
			detail = strconv.FormatInt(*req.RoleID, 10)
			s.st.DB.QueryRow(r.Context(), `SELECT name FROM roles WHERE id=$1`, *req.RoleID).Scan(&detail)
		}
		s.audit(r, "user.role", "user", id, detail)
	}
	s.done(w, err)
}

func (s *Server) handleAdminLog(w http.ResponseWriter, r *http.Request) {
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	entries, err := s.st.ListLog(r.Context(), 100, max(0, offset))
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"entries": entries})
}

// ---- share-card look ----

// The choices match web/src/components/share.jsx.
var (
	cardColorKeys = map[string]bool{"": true, "paper": true, "ink": true, "red": true, "lapis": true, "olive": true, "kahgel": true,
		"white": true, "stone": true, "saffron": true, "gold": true, "pistachio": true, "sky": true, "rose": true,
		"orange": true, "pomegranate": true, "cobalt": true, "turquoise": true, "forest": true, "walnut": true}
	hexColorRe   = regexp.MustCompile(`^#[0-9a-f]{6}$`)
	cardPatterns = map[string]bool{"": true, "none": true, "girih": true, "arches": true, "columns": true, "garden": true, "shamseh": true,
		"mehrab": true, "azadi": true, "arcs": true, "blocks": true, "grid": true}
)

// validCardColor: a named colour from the list, or any "#rrggbb" picked with
// the custom colour button. "" means "never set" (default picture).
func validCardColor(c string) bool { return cardColorKeys[c] || hexColorRe.MatchString(c) }

// handleCardStyle lets the person who opened a word, or staff who moderate
// words, choose the colour and pattern its share card uses.
func (s *Server) handleCardStyle(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Color   string `json:"color"`
		Pattern string `json:"pattern"`
		Image   *int64 `json:"image"` // library picture; null or 0 = none
	}
	if !readJSON(w, r, &req) {
		return
	}
	if !validCardColor(req.Color) || !cardPatterns[req.Pattern] {
		writeErr(w, 400, "این طرح در فهرست نیست")
		return
	}
	owner, err := s.st.WordOwner(r.Context(), id)
	if err != nil {
		s.done(w, err)
		return
	}
	me := currentUser(r)
	staff := me.Can("words.moderate")
	if owner != me.ID && !staff {
		writeErr(w, 403, "فقط کسی که واژه را گذاشته می‌تواند طرح کارتش را عوض کند")
		return
	}
	if req.Image != nil && *req.Image <= 0 {
		req.Image = nil
	}
	if req.Image != nil {
		img, err := s.st.CardImageByID(r.Context(), *req.Image)
		if err != nil || img.Hidden {
			writeErr(w, 400, "این تصویر در کتابخانه نیست")
			return
		}
	}
	err = s.st.SetCardStyle(r.Context(), id, req.Color, req.Pattern)
	if err == nil {
		err = s.st.SetCardImage(r.Context(), id, req.Image)
	}
	if err == nil && owner != me.ID {
		detail := req.Color + "/" + req.Pattern
		if req.Image != nil {
			detail += fmt.Sprintf("/image %d", *req.Image)
		}
		s.audit(r, "word.card", "word", id, detail)
	}
	s.done(w, err)
}
