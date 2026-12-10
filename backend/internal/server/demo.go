package server

import (
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/ghandeparsi/api/internal/demo"
)

// Demo data from the admin panel, for the local build only. Every route checks
// cfg.DemoEnabled (DEMO_SEED=1 and not an https site); the status route then
// reports enabled:false, and seed/wipe answer 404 as if they did not exist.

// GET /api/admin/demo → {"enabled": bool}
func (s *Server) handleAdminDemoStatus(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]bool{"enabled": s.cfg.DemoEnabled})
}

// POST /api/admin/demo/seed {"users": n}  (same as: api demo-seed n)
func (s *Server) handleAdminDemoSeed(w http.ResponseWriter, r *http.Request) {
	if !s.cfg.DemoEnabled {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Users int `json:"users"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if req.Users < 0 || req.Users > 20000 {
		writeErr(w, 400, "تعداد باید بین ۰ و ۲۰٬۰۰۰ باشد")
		return
	}
	err := demo.Seed(r.Context(), s.st.DB, demo.Options{
		Users:     req.Users,
		WordsFile: os.Getenv("DEMO_WORDS"),
		Seed:      uint64(time.Now().UnixNano()),
	})
	if err != nil {
		s.internal(w, err)
		return
	}
	s.audit(r, "demo.seed", "", 0, strconv.Itoa(req.Users))
	w.WriteHeader(204)
}

// POST /api/admin/demo/wipe  (same as: api demo-wipe)
func (s *Server) handleAdminDemoWipe(w http.ResponseWriter, r *http.Request) {
	if !s.cfg.DemoEnabled {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	err := demo.Wipe(r.Context(), s.st.DB)
	if err == nil {
		s.audit(r, "demo.wipe", "", 0, "")
	}
	s.done(w, err)
}
