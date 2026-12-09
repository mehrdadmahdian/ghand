package server

import (
	"net/http"
	"strings"
)

// handleDeleteMe removes the signed-in person's account (launch item 3). They
// confirm by typing their email. Their words and suggestions stay on the site
// without a name; their votes, sessions, notifications and email digest go.
func (s *Server) handleDeleteMe(w http.ResponseWriter, r *http.Request) {
	u := currentUser(r)
	var b emailBody
	if !readJSON(w, r, &b) {
		return
	}
	if !strings.EqualFold(strings.TrimSpace(b.Email), u.Email) {
		writeErr(w, 400, "ایمیل واردشده با ایمیل حسابت یکی نیست")
		return
	}
	if u.IsAdmin() {
		writeErr(w, 403, "حساب مدیر اصلی را از اینجا نمی‌شود حذف کرد. با «تماس با ما» خبر بده.")
		return
	}
	if err := s.st.DeleteOwnAccount(r.Context(), u.ID, u.Email); err != nil {
		s.internal(w, err)
		return
	}
	if c, err := r.Cookie(sessionCookie); err == nil {
		s.st.DeleteSession(r.Context(), hashToken(c.Value))
	}
	s.clearCookie(w, sessionCookie, "/")
	w.WriteHeader(204)
}
