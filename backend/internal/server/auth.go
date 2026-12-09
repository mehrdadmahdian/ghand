package server

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/mail"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ghandeparsi/api/internal/store"
	"golang.org/x/crypto/bcrypt"
	"golang.org/x/oauth2"
)

const (
	sessionCookie = "gp_session"
	oauthCookie   = "gp_oauth"
	nextCookie    = "gp_next"
	sessionTTL    = 30 * 24 * time.Hour
	bcryptCost    = 12
)

// Used so that a login for an unknown email costs the same as a real one.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("ghande-parsi-timing-guard"), bcryptCost)

func randomToken(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

func hashToken(t string) []byte {
	h := sha256.Sum256([]byte(t))
	return h[:]
}

func (s *Server) startSession(w http.ResponseWriter, r *http.Request, userID int64) error {
	token := randomToken(32)
	exp := time.Now().Add(sessionTTL)
	if err := s.st.CreateSession(r.Context(), hashToken(token), userID, exp); err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: token, Path: "/", Expires: exp,
		HttpOnly: true, Secure: s.cfg.SecureCookies, SameSite: http.SameSiteLaxMode,
	})
	return nil
}

func (s *Server) clearCookie(w http.ResponseWriter, name, path string) {
	http.SetCookie(w, &http.Cookie{Name: name, Value: "", Path: path, MaxAge: -1, HttpOnly: true, Secure: s.cfg.SecureCookies, SameSite: http.SameSiteLaxMode})
}

type meUser struct {
	*store.User
	Email         string   `json:"email"`
	EmailVerified bool     `json:"emailVerified"`
	IsAdmin       bool     `json:"isAdmin,omitempty"`      // can open the admin panel
	IsSuperAdmin  bool     `json:"isSuperAdmin,omitempty"` // made from the CLI; can do everything
	RoleName      string   `json:"roleName,omitempty"`
	Permissions   []string `json:"permissions,omitempty"`
	Theme         string   `json:"theme"`
	AdultOK       bool     `json:"adultOk"`
}

type meResponse struct {
	User *meUser `json:"user"`
}

func me(u *store.User) meResponse {
	if u == nil {
		return meResponse{}
	}
	m := &meUser{User: u, Email: u.Email, EmailVerified: u.EmailVerified, IsAdmin: u.IsStaff(), IsSuperAdmin: u.IsAdmin(), RoleName: u.RoleName, Permissions: u.Permissions, Theme: u.Theme, AdultOK: u.AdultOK}
	if u.IsAdmin() {
		m.Permissions = store.Permissions
	}
	return meResponse{User: m}
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, me(currentUser(r)))
}

// lockedMsg tells the person when they can try again, in minutes.
func lockedMsg(until time.Time) string {
	mins := int(time.Until(until).Minutes()) + 1
	return fmt.Sprintf("چند بار گذرواژه‌ی اشتباه وارد شده. این حساب حدود %s دقیقه قفل است؛ بعد دوباره امتحان کن.", faDigits(mins))
}

const blockedMsg = "این حساب مسدود شده. اگه فکر می‌کنی اشتباه شده، از «تماس با ما» خبرمون کن."

func (s *Server) handleProviders(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]bool{"google": s.cfg.Google != nil, "password": true})
}

type credentials struct {
	Email       string `json:"email"`
	Password    string `json:"password"`
	DisplayName string `json:"displayName"`
}

func normalizeEmail(e string) (string, bool) {
	e = strings.TrimSpace(e)
	addr, err := mail.ParseAddress(e)
	if err != nil || addr.Address != e || len(e) > 254 {
		return "", false
	}
	return strings.ToLower(e), true
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	var c credentials
	if !readJSON(w, r, &c) {
		return
	}
	email, ok := normalizeEmail(c.Email)
	if !ok {
		writeErr(w, 400, "ایمیل درست نیست")
		return
	}
	if len(c.Password) < 8 || len(c.Password) > 72 {
		writeErr(w, 400, "گذرواژه باید بین ۸ تا ۷۲ نویسه باشد")
		return
	}
	name := cleanText(c.DisplayName)
	if n := utf8.RuneCountInString(name); n < 2 || n > 40 {
		writeErr(w, 400, "نام نمایشی باید بین ۲ تا ۴۰ نویسه باشد")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(c.Password), bcryptCost)
	if err != nil {
		s.internal(w, err)
		return
	}
	h := string(hash)
	u, err := s.st.CreateUser(r.Context(), email, name, &h, nil, false, "")
	if errors.Is(err, store.ErrDuplicate) {
		writeErr(w, 409, "با این ایمیل قبلاً حساب ساخته شده؛ وارد شو")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	if err := s.startSession(w, r, u.ID); err != nil {
		s.internal(w, err)
		return
	}
	go s.sendVerification(context.WithoutCancel(r.Context()), u)
	writeJSON(w, 201, me(u))
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var c credentials
	if !readJSON(w, r, &c) {
		return
	}
	email, _ := normalizeEmail(c.Email)
	u, err := s.st.UserByEmail(r.Context(), email)
	if err != nil && !isNotFound(err) {
		s.internal(w, err)
		return
	}
	if u != nil {
		// A locked account refuses password sign-in until the lock runs out.
		if until, _ := s.st.LockedUntil(r.Context(), u.ID); until != nil {
			writeErr(w, 429, lockedMsg(*until))
			return
		}
	}
	hash := dummyHash
	if u != nil && u.PasswordHash != nil {
		hash = []byte(*u.PasswordHash)
	}
	pwOK := bcrypt.CompareHashAndPassword(hash, []byte(c.Password)) == nil
	if u == nil || u.PasswordHash == nil || !pwOK {
		if u != nil && u.PasswordHash != nil {
			until, err := s.st.RecordLoginFailure(r.Context(), u.ID)
			if err != nil {
				s.internal(w, err)
				return
			}
			if until != nil {
				writeErr(w, 429, lockedMsg(*until))
				return
			}
		}
		writeErr(w, 401, "ایمیل یا گذرواژه درست نیست")
		return
	}
	if u.IsBlocked() {
		writeErr(w, 403, blockedMsg)
		return
	}
	if err := s.st.ClearLoginFailures(r.Context(), u.ID); err != nil {
		s.internal(w, err)
		return
	}
	if err := s.startSession(w, r, u.ID); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, me(u))
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(sessionCookie); err == nil {
		s.st.DeleteSession(r.Context(), hashToken(c.Value))
	}
	s.clearCookie(w, sessionCookie, "/")
	w.WriteHeader(204)
}

// ---- Google OAuth (authorization code + PKCE + state) ----

func (s *Server) handleGoogleStart(w http.ResponseWriter, r *http.Request) {
	if s.cfg.Google == nil {
		writeErr(w, 404, "ورود با گوگل فعال نیست")
		return
	}
	state := randomToken(24)
	verifier := oauth2.GenerateVerifier()
	http.SetCookie(w, &http.Cookie{
		Name: oauthCookie, Value: state + "." + verifier, Path: "/api/auth/google", MaxAge: 600,
		HttpOnly: true, Secure: s.cfg.SecureCookies, SameSite: http.SameSiteLaxMode,
	})
	// Where to land after sign-in (a path on this site only), e.g. back to the word page.
	if next := safeNextPath(r.URL.Query().Get("next")); next != "" {
		http.SetCookie(w, &http.Cookie{
			Name: nextCookie, Value: url.QueryEscape(next), Path: "/api/auth/google", MaxAge: 600,
			HttpOnly: true, Secure: s.cfg.SecureCookies, SameSite: http.SameSiteLaxMode,
		})
	}
	url := s.cfg.Google.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier), oauth2.SetAuthURLParam("prompt", "select_account"))
	http.Redirect(w, r, url, http.StatusFound)
}

type googleUser struct {
	Sub           string `json:"sub"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	Name          string `json:"name"`
	Picture       string `json:"picture"`
}

func (s *Server) handleGoogleCallback(w http.ResponseWriter, r *http.Request) {
	fail := func(reason string) {
		http.Redirect(w, r, s.cfg.AppOrigin+"/login?error="+reason, http.StatusFound)
	}
	if s.cfg.Google == nil {
		fail("google_disabled")
		return
	}
	c, err := r.Cookie(oauthCookie)
	s.clearCookie(w, oauthCookie, "/api/auth/google")
	if err != nil {
		fail("state")
		return
	}
	state, verifier, ok := strings.Cut(c.Value, ".")
	if !ok || subtle.ConstantTimeCompare([]byte(state), []byte(r.URL.Query().Get("state"))) != 1 {
		fail("state")
		return
	}
	if r.URL.Query().Get("error") != "" {
		fail("denied")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	tok, err := s.cfg.Google.Exchange(ctx, r.URL.Query().Get("code"), oauth2.VerifierOption(verifier))
	if err != nil {
		fail("exchange")
		return
	}
	gu, err := fetchGoogleUser(ctx, s.cfg.Google.Client(ctx, tok))
	if err != nil || gu.Sub == "" || !gu.EmailVerified {
		fail("profile")
		return
	}
	u, err := s.findOrCreateGoogleUser(ctx, gu)
	if err != nil {
		s.internal(w, err)
		return
	}
	if u.IsBlocked() {
		fail("blocked")
		return
	}
	if err := s.startSession(w, r, u.ID); err != nil {
		s.internal(w, err)
		return
	}
	dest := "/"
	if nc, err := r.Cookie(nextCookie); err == nil {
		if p, err := url.QueryUnescape(nc.Value); err == nil && safeNextPath(p) != "" {
			dest = p
		}
	}
	s.clearCookie(w, nextCookie, "/api/auth/google")
	http.Redirect(w, r, s.cfg.AppOrigin+dest, http.StatusFound)
}

// safeNextPath accepts only a relative path on this site ("/w/12#s3"), never a
// full URL or a protocol-relative one, so sign-in can't send people elsewhere.
func safeNextPath(p string) string {
	if p == "" || len(p) > 300 || !strings.HasPrefix(p, "/") || strings.HasPrefix(p, "//") || strings.ContainsAny(p, "\\\r\n") {
		return ""
	}
	return p
}

func fetchGoogleUser(ctx context.Context, client *http.Client) (*googleUser, error) {
	req, _ := http.NewRequestWithContext(ctx, "GET", "https://openidconnect.googleapis.com/v1/userinfo", nil)
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("userinfo status %d", res.StatusCode)
	}
	var gu googleUser
	err = json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(&gu)
	return &gu, err
}

func (s *Server) findOrCreateGoogleUser(ctx context.Context, gu *googleUser) (*store.User, error) {
	if u, err := s.st.UserByGoogleSub(ctx, gu.Sub); err == nil {
		return u, nil
	} else if !isNotFound(err) {
		return nil, err
	}
	email := strings.ToLower(gu.Email)
	if u, err := s.st.UserByEmail(ctx, email); err == nil {
		return s.st.LinkGoogle(ctx, u, gu.Sub, gu.Picture)
	} else if !isNotFound(err) {
		return nil, err
	}
	name := cleanText(gu.Name)
	if utf8.RuneCountInString(name) < 2 {
		name = strings.SplitN(email, "@", 2)[0]
	}
	if utf8.RuneCountInString(name) > 40 {
		name = string([]rune(name)[:40])
	}
	sub := gu.Sub
	return s.st.CreateUser(ctx, email, name, nil, &sub, true, gu.Picture)
}
