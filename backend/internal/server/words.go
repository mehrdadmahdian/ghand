package server

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/ghandeparsi/api/internal/store"
)

// cleanText trims, collapses whitespace, drops control characters and
// normalizes Arabic yeh/kaf to their Persian forms so «كامنت» == «کامنت».
func cleanText(s string) string {
	r := strings.NewReplacer("ي", "ی", "ك", "ک", "ى", "ی", "ـ", "")
	s = r.Replace(s)
	var b strings.Builder
	space := false
	for _, ch := range s {
		if ch == '‌' { // keep ZWNJ (نیم‌فاصله)
			b.WriteRune(ch)
			space = false
			continue
		}
		if unicode.IsSpace(ch) {
			space = true
			continue
		}
		if unicode.IsControl(ch) || unicode.Is(unicode.Cf, ch) {
			continue
		}
		if space && b.Len() > 0 {
			b.WriteByte(' ')
		}
		space = false
		b.WriteRune(ch)
	}
	return b.String()
}

// cleanParagraph is like cleanText but keeps line breaks.
func cleanParagraph(s string) string {
	lines := strings.Split(strings.ReplaceAll(s, "\r\n", "\n"), "\n")
	out := make([]string, 0, len(lines))
	for _, l := range lines {
		out = append(out, cleanText(l))
	}
	return strings.TrimSpace(strings.Join(out, "\n"))
}

func runeLen(s string) int { return utf8.RuneCountInString(s) }

func pathID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	return id, err == nil && id > 0
}

func (s *Server) handleStats(w http.ResponseWriter, r *http.Request) {
	st, err := s.st.Stats(r.Context())
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, st)
}

func (s *Server) handleListWords(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	offset, _ := strconv.Atoi(q.Get("offset"))
	if offset < 0 || offset > 10000 {
		offset = 0
	}
	sort := q.Get("sort")
	query := cleanText(q.Get("q"))
	if runeLen(query) > 60 {
		query = string([]rune(query)[:60])
	}
	kind := q.Get("kind")
	if kind != "find" && kind != "coin" {
		kind = ""
	}
	filter := q.Get("filter")
	if filter != "empty" && filter != "noneed" {
		filter = ""
	}
	cat := strings.ToLower(q.Get("cat"))
	if !slugRe.MatchString(cat) {
		cat = ""
	}
	words, err := s.st.ListWords(r.Context(), store.ListOpts{Sort: sort, Query: query, Limit: limit, Offset: offset, Kind: kind, Filter: filter, ShowAdult: seesAdult(r), Category: cat})
	if err != nil {
		s.internal(w, err)
		return
	}
	out := map[string]any{"words": words}
	if offset == 0 {
		if c, err := s.st.FilterCounts(r.Context(), seesAdult(r)); err == nil {
			out["counts"] = c
		}
	}
	writeJSON(w, 200, out)
}

func (s *Server) handleGetWord(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	word, err := s.st.GetWord(r.Context(), id, viewerID(r), currentUser(r).Can("words.moderate") || currentUser(r).Can("reports.manage"))
	if isNotFound(err) {
		writeErr(w, 404, "این واژه پیدا نشد")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	if gateWord(w, r, word) {
		return
	}
	if !seesAdult(r) {
		s.hideAdultSuggestions(r, word)
	}
	word.Followers, word.Following, _ = s.st.FollowInfo(r.Context(), id, viewerID(r))
	word.CommentCount, _ = s.st.CommentCount(r.Context(), id)
	if word.Notes, err = s.st.Notes(r.Context(), id, viewerID(r)); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, word)
}

type createWordReq struct {
	CardColor   string   `json:"cardColor"`
	CardPattern string   `json:"cardPattern"`
	Term        string   `json:"term"`
	TermEn      string   `json:"termEn"`
	Kind        string   `json:"kind"`
	Context     string   `json:"context"`
	Suggestions []string `json:"suggestions"`
}

func (s *Server) handleCreateWord(w http.ResponseWriter, r *http.Request) {
	var req createWordReq
	if !readJSON(w, r, &req) {
		return
	}
	term := cleanText(req.Term)
	ctxText := cleanParagraph(req.Context)
	termEn, ok := cleanTermEn(req.TermEn)
	if !ok {
		writeErr(w, 400, "شکل انگلیسی حداکثر ۶۰ نویسه‌ی لاتین است")
		return
	}
	if n := runeLen(term); n < 1 || n > 60 {
		writeErr(w, 400, "واژه باید بین ۱ تا ۶۰ نویسه باشد")
		return
	}
	if runeLen(ctxText) > 500 {
		writeErr(w, 400, "توضیح حداکثر ۵۰۰ نویسه است")
		return
	}
	if req.Kind == "" {
		req.Kind = "find"
	}
	if req.Kind != "find" && req.Kind != "coin" {
		writeErr(w, 400, "نوع واژه نامعتبر است")
		return
	}
	if len(req.Suggestions) > 3 {
		writeErr(w, 400, "حداکثر سه پیشنهاد اولیه")
		return
	}
	var alts []string
	for _, a := range req.Suggestions {
		a = cleanText(a)
		if a == "" {
			continue
		}
		if runeLen(a) > 60 {
			writeErr(w, 400, "هر پیشنهاد حداکثر ۶۰ نویسه است")
			return
		}
		alts = append(alts, a)
	}
	if len(alts) == 0 {
		writeErr(w, 400, "یک معادل فارسی پیشنهاد بده")
		return
	}
	if !validCardColor(req.CardColor) || !cardPatterns[req.CardPattern] {
		writeErr(w, 400, "این طرح در فهرست نیست")
		return
	}
	if s.holdDuplicate(w, r, store.DupeInput{UserID: currentUser(r).ID, Term: term, Context: ctxText, Kind: req.Kind,
		CardColor: req.CardColor, CardPattern: req.CardPattern, Suggestions: alts}) {
		return
	}
	id, err := s.st.CreateWord(r.Context(), currentUser(r).ID, term, ctxText, req.Kind, req.CardColor, req.CardPattern, alts)
	if errors.Is(err, store.ErrDuplicate) {
		writeJSON(w, 409, map[string]any{"error": "این واژه قبلاً به رأی گذاشته شده", "id": id})
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	if termEn != "" {
		if err := s.st.SetTermEn(r.Context(), id, termEn); err != nil {
			s.internal(w, err)
			return
		}
	}
	writeJSON(w, 201, map[string]int64{"id": id})
}

type createSuggestionReq struct {
	Text    string `json:"text"`
	Note    string `json:"note"`
	Example string `json:"example"`
	SenseID int64  `json:"senseId"` // 0: the main sense
}

func (s *Server) handleCreateSuggestion(w http.ResponseWriter, r *http.Request) {
	wordID, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req createSuggestionReq
	if !readJSON(w, r, &req) {
		return
	}
	text, note, example := cleanText(req.Text), cleanParagraph(req.Note), cleanText(req.Example)
	if n := runeLen(text); n < 1 || n > 60 {
		writeErr(w, 400, "پیشنهاد باید بین ۱ تا ۶۰ نویسه باشد")
		return
	}
	if runeLen(example) > 300 {
		writeErr(w, 400, "جمله‌ی نمونه حداکثر ۳۰۰ نویسه است")
		return
	}
	if runeLen(note) > 300 {
		writeErr(w, 400, "توضیح حداکثر ۳۰۰ نویسه است")
		return
	}
	id, err := s.st.CreateSuggestion(r.Context(), currentUser(r).ID, wordID, req.SenseID, text, note, example)
	switch {
	case errors.Is(err, store.ErrDuplicate):
		writeErr(w, 409, "این پیشنهاد برای همین معنی قبلاً ثبت شده؛ به آن رأی بدهید")
	case isNotFound(err):
		writeErr(w, 404, "این واژه پیدا نشد")
	case err != nil:
		s.internal(w, err)
	default:
		if err := s.st.OnNewSuggestion(r.Context(), wordID, id, currentUser(r).ID, text); err != nil {
			slog.Error("notify new suggestion", "err", err)
		}
		writeJSON(w, 201, map[string]int64{"id": id})
	}
}

type voteReq struct {
	Value int `json:"value"`
}

func (s *Server) handleVote(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req voteReq
	if !readJSON(w, r, &req) {
		return
	}
	if req.Value < -1 || req.Value > 1 {
		writeErr(w, 400, "رأی نامعتبر")
		return
	}
	err := s.st.Vote(r.Context(), currentUser(r).ID, id, req.Value)
	if isNotFound(err) {
		writeErr(w, 404, "این پیشنهاد پیدا نشد")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	if err := s.st.OnVote(r.Context(), id, currentUser(r).ID, req.Value); err != nil {
		slog.Error("notify vote", "err", err)
	}
	w.WriteHeader(204)
}

func (s *Server) handleProfile(w http.ResponseWriter, r *http.Request) {
	u, err := s.st.UserByUsername(r.Context(), r.PathValue("username"))
	if isNotFound(err) {
		writeErr(w, 404, "این کاربر پیدا نشد")
		return
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	words, err := s.st.ListWords(r.Context(), store.ListOpts{CreatedBy: u.ID, Limit: 50, ShowAdult: seesAdult(r)})
	if err != nil {
		s.internal(w, err)
		return
	}
	suggs, err := s.st.SuggestionsByUser(r.Context(), u.ID, viewerID(r))
	if err != nil {
		s.internal(w, err)
		return
	}
	if !seesAdult(r) {
		kept := suggs[:0]
		for _, sg := range suggs {
			if !sg.Adult && !sg.WordAdult {
				kept = append(kept, sg)
			}
		}
		suggs = kept
	}
	given, received, err := s.st.VoteTotals(r.Context(), u.ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"user": u, "words": words, "suggestions": suggs,
		"votesGiven": given, "votesReceived": received})
}

type updateMeReq struct {
	DisplayName string `json:"displayName"`
	Bio         string `json:"bio"`
}

func (s *Server) handleUpdateMe(w http.ResponseWriter, r *http.Request) {
	var req updateMeReq
	if !readJSON(w, r, &req) {
		return
	}
	name, bio := cleanText(req.DisplayName), cleanParagraph(req.Bio)
	if n := runeLen(name); n < 2 || n > 40 {
		writeErr(w, 400, "نام نمایشی باید بین ۲ تا ۴۰ نویسه باشد")
		return
	}
	if runeLen(bio) > 160 {
		writeErr(w, 400, "معرفی حداکثر ۱۶۰ نویسه است")
		return
	}
	u, err := s.st.UpdateProfile(r.Context(), currentUser(r).ID, name, bio)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, me(u))
}

type reportReq struct {
	Reason       string `json:"reason"`
	Note         string `json:"note"`
	SuggestionID *int64 `json:"suggestionId"`
	CommentID    *int64 `json:"commentId"`
	NoteID       *int64 `json:"noteId"`
}

var reportReasons = map[string]bool{"off_topic": true, "offensive": true, "spam": true, "duplicate": true, "other": true}

func (s *Server) handleReport(w http.ResponseWriter, r *http.Request) {
	wordID, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req reportReq
	if !readJSON(w, r, &req) {
		return
	}
	note := cleanParagraph(req.Note)
	if !reportReasons[req.Reason] {
		writeErr(w, 400, "دلیل گزارش را انتخاب کن")
		return
	}
	if runeLen(note) > 300 {
		writeErr(w, 400, "توضیح حداکثر ۳۰۰ نویسه است")
		return
	}
	err := s.st.CreateReport(r.Context(), currentUser(r).ID, wordID, store.ReportTarget{SuggestionID: req.SuggestionID, CommentID: req.CommentID, NoteID: req.NoteID}, req.Reason, note)
	switch {
	case errors.Is(err, store.ErrDuplicate):
		writeErr(w, 409, "قبلاً این را گزارش داده‌ای؛ داریم بررسی‌اش می‌کنیم")
	case isNotFound(err):
		writeErr(w, 404, "پیدا نشد")
	case err != nil:
		s.internal(w, err)
	default:
		w.WriteHeader(204)
	}
}

// handleNoNeed adds or takes back the viewer's vote for the standing option
// «نیازی به جایگزین نیست». Body: {"value": true|false}.
func (s *Server) handleNoNeed(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var req struct {
		Value   bool  `json:"value"`
		SenseID int64 `json:"senseId"` // 0: the main sense
	}
	if !readJSON(w, r, &req) {
		return
	}
	votes, leads, err := s.st.VoteNoNeed(r.Context(), id, req.SenseID, currentUser(r).ID, req.Value)
	if err != nil {
		s.done(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"up": votes, "myVote": req.Value, "noNeed": leads})
}

// cleanTermEn tidies the optional English form: plain Latin letters, digits,
// spaces and the usual punctuation, at most 60 characters. ok is false when it
// is too long or contains anything else.
func cleanTermEn(v string) (string, bool) {
	v = cleanText(v)
	if runeLen(v) > 60 {
		return "", false
	}
	for _, r := range v {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || strings.ContainsRune(" -'.&/", r)) {
			return "", false
		}
	}
	return v, true
}
