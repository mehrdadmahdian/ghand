package server

import (
	"fmt"
	"html/template"
	"net/http"
	"strconv"
)

// Link-preview page for crawlers (Twitter/X, Telegram, WhatsApp, …). nginx
// routes /w/{id} here only for known bot user agents; people get the SPA.
var ogTmpl = template.Must(template.New("og").Parse(`<!doctype html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8">
<title>{{.Title}}</title>
<meta name="description" content="{{.Desc}}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="قند پارسی">
<meta property="og:locale" content="fa_IR">
<meta property="og:title" content="{{.Title}}">
<meta property="og:description" content="{{.Desc}}">
<meta property="og:url" content="{{.URL}}">
<meta property="og:image" content="{{.Image}}">
<meta property="og:image:width" content="{{.ImageW}}">
<meta property="og:image:height" content="{{.ImageH}}">
<meta property="og:image:alt" content="{{.Title}}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{{.Title}}">
<meta name="twitter:description" content="{{.Desc}}">
<meta name="twitter:image" content="{{.Image}}">
</head><body><h1>{{.Title}}</h1><p>{{.Desc}}</p><a href="{{.URL}}">{{.URL}}</a></body></html>`))

func faDigits(n int) string {
	s := []rune(strconv.Itoa(n))
	for i, r := range s {
		if r >= '0' && r <= '9' {
			s[i] = '۰' + (r - '0')
		}
	}
	return string(s)
}

func (s *Server) handleOG(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	data := map[string]string{
		"Title":  "قند پارسی: معادل فارسی واژه‌های فرنگی",
		"Desc":   "برای واژه‌های بیگانه‌ی روزمره جایگزین فارسی پیشنهاد بده و به بهترین‌ها رأی بده.",
		"URL":    s.cfg.AppOrigin + "/",
		"Image":  s.cfg.AppOrigin + "/img/og.jpg",
		"ImageW": "1200",
		"ImageH": "630",
	}
	if ok {
		// 18+ words get the site's neutral preview; bots never confirm an age.
		if word, err := s.st.GetWord(r.Context(), id, 0, false); err == nil && !word.Adult {
			s.hideAdultSuggestions(r, word)
			data["URL"] = fmt.Sprintf("%s/w/%d", s.cfg.AppOrigin, id)
			data["Title"] = fmt.Sprintf("به‌جای «%s» چه بگوییم؟", word.Term)
			data["Image"] = fmt.Sprintf("%s/api/og/words/%d/card.png", s.cfg.AppOrigin, id)
			if word.NoNeed {
				data["Title"] = fmt.Sprintf("«%s»: نیازی به جایگزین نیست", word.Term)
			} else if word.Top != nil {
				data["Desc"] = fmt.Sprintf("پیشنهاد پیشتاز: «%s» · %s پیشنهاد و %s رأی تا امروز.",
					word.Top.Text, faDigits(word.SuggestionCount), faDigits(word.VoteCount))
			}
		}
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	w.Header().Set("Content-Security-Policy", "default-src 'none'")
	ogTmpl.Execute(w, data)
}
