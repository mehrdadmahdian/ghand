package server

import (
	"net/http"
	"slices"
)

// Colour themes the web app ships. The keys name a family, not a shade, so a
// theme's exact colours can change without touching saved choices.
var themes = []string{"blue", "green"}

const settingTheme = "site.theme"

func validTheme(t string) bool { return slices.Contains(themes, t) }

func (s *Server) siteTheme(r *http.Request) string {
	if v, ok, err := s.st.Setting(r.Context(), settingTheme); err == nil && ok && validTheme(v) {
		return v
	}
	return themes[0]
}

// GET /api/site: public, so guests get the default theme too.
func (s *Server) handleSite(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]any{"theme": s.siteTheme(r), "themes": themes})
}

// PUT /api/me/theme {"theme": "blue" | "green" | ""}; "" goes back to the site default.
func (s *Server) handleSetMyTheme(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Theme string `json:"theme"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if req.Theme != "" && !validTheme(req.Theme) {
		writeErr(w, 400, "این طرح وجود ندارد")
		return
	}
	s.done(w, s.st.SetTheme(r.Context(), currentUser(r).ID, req.Theme))
}

// PUT /api/admin/site/theme {"theme": "blue"}: the default for everyone who hasn't picked one.
func (s *Server) handleAdminSiteTheme(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Theme string `json:"theme"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if !validTheme(req.Theme) {
		writeErr(w, 400, "این طرح وجود ندارد")
		return
	}
	err := s.st.SetSetting(r.Context(), settingTheme, req.Theme)
	if err == nil {
		s.audit(r, "site.theme", "", 0, req.Theme)
	}
	s.done(w, err)
}
