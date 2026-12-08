package server

// Server-side share card for link previews (og:image). Crawlers can't run our
// canvas code, so the same card is drawn here in Go: Vazirmatn glyphs shaped
// with go-text (HarfBuzz port) and rasterised with x/image/vector.

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"net/http"
	"net/url"
	"sync"
	"unicode"

	"github.com/go-text/typesetting/di"
	"github.com/go-text/typesetting/font"
	ot "github.com/go-text/typesetting/font/opentype"
	"github.com/go-text/typesetting/language"
	"github.com/go-text/typesetting/shaping"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"

	"github.com/ghandeparsi/api/internal/store"
)

//go:embed fonts/*.ttf
var fontFS embed.FS

var (
	facesOnce sync.Once
	faceBlack *font.Face
	faceBold  *font.Face
	faceMed   *font.Face
	facesErr  error
)

func loadFaces() error {
	facesOnce.Do(func() {
		load := func(name string) *font.Face {
			b, err := fontFS.ReadFile("fonts/" + name)
			if err != nil {
				facesErr = err
				return nil
			}
			f, err := font.ParseTTF(bytes.NewReader(b))
			if err != nil {
				facesErr = err
			}
			return f
		}
		faceBlack = load("Vazirmatn-Black.ttf")
		faceBold = load("Vazirmatn-Bold.ttf")
		faceMed = load("Vazirmatn-Medium.ttf")
	})
	return facesErr
}

// cardTheme mirrors COLORS in web/src/components/share.jsx.
type cardTheme struct {
	bg, fg, soft, accent, mark, markFg color.RGBA
}

func rgb(hex string, a uint8) color.RGBA {
	var r, g, b uint8
	fmt.Sscanf(hex, "#%02x%02x%02x", &r, &g, &b)
	return color.RGBA{r, g, b, a}
}

func themeFor(key string) cardTheme {
	light := func(bg string) cardTheme {
		return cardTheme{bg: rgb(bg, 255), fg: rgb("#1c1a16", 255), soft: rgb("#45403a", 255), accent: rgb("#b8432a", 255), mark: rgb("#1c1a16", 255), markFg: rgb(bg, 255)}
	}
	dark := func(bg, accent string) cardTheme {
		return cardTheme{bg: rgb(bg, 255), fg: rgb("#f7f3ea", 255), soft: rgb("#d9d2c4", 255), accent: rgb(accent, 255), mark: rgb("#f2ede3", 255), markFg: rgb(bg, 255)}
	}
	switch key {
	case "kahgel":
		return light("#cdb894")
	case "ink":
		return dark("#1c1a16", "#b8432a")
	case "red":
		return dark("#b8432a", "#1c1a16")
	case "lapis":
		return dark("#203048", "#e28060")
	case "olive":
		return dark("#4a5436", "#e28060")
	}
	return light("#f2ede3")
}

// ---- text ----

type run struct {
	out shaping.Output
	rtl bool
}

func isLTRRune(r rune) bool {
	return r < 0x80 && (unicode.IsLetter(r) || unicode.IsDigit(r)) || (r >= '۰' && r <= '۹')
}

// layoutLine splits a line into direction runs and shapes each one. Neutral
// characters (spaces, punctuation) stay with the surrounding Persian.
func layoutLine(text string, face *font.Face, size float64) ([]run, fixed.Int26_6) {
	rs := []rune(text)
	var runs []run
	var total fixed.Int26_6
	sh := shaping.HarfbuzzShaper{}
	for i := 0; i < len(rs); {
		ltr := isLTRRune(rs[i])
		j := i + 1
		for j < len(rs) {
			if isLTRRune(rs[j]) != ltr {
				// Let ".", "/" and ":" inside Latin text (a link) stay Latin.
				if ltr && (rs[j] == '.' || rs[j] == '/' || rs[j] == ':' || rs[j] == '-') && j+1 < len(rs) && isLTRRune(rs[j+1]) {
					j++
					continue
				}
				break
			}
			j++
		}
		in := shaping.Input{Text: rs, RunStart: i, RunEnd: j, Face: face, Size: fixed.Int26_6(size * 64)}
		if ltr {
			in.Direction, in.Script, in.Language = di.DirectionLTR, language.Latin, language.NewLanguage("en")
		} else {
			in.Direction, in.Script, in.Language = di.DirectionRTL, language.Arabic, language.NewLanguage("fa")
		}
		out := sh.Shape(in)
		runs = append(runs, run{out: out, rtl: !ltr})
		total += out.Advance
		i = j
	}
	return runs, total
}

// drawLine draws an RTL paragraph line with its right edge at x.
// It returns the line's width in pixels.
func drawLine(dst *image.RGBA, text string, face *font.Face, size float64, x, baseline float64, c color.Color) float64 {
	runs, total := layoutLine(text, face, size)
	scale := size / float64(face.Upem())
	pen := x
	for _, rn := range runs {
		pen -= float64(rn.out.Advance) / 64
		gx := pen
		for _, g := range rn.out.Glyphs {
			drawGlyph(dst, face, g.GlyphID, gx+float64(g.XOffset)/64, baseline-float64(g.YOffset)/64, scale, c)
			gx += float64(g.XAdvance) / 64
		}
	}
	return float64(total) / 64
}

func lineWidth(text string, face *font.Face, size float64) float64 {
	_, total := layoutLine(text, face, size)
	return float64(total) / 64
}

// fitSize shrinks the font until the text fits in maxW.
func fitSize(text string, face *font.Face, size, maxW, min float64) float64 {
	for size > min && lineWidth(text, face, size) > maxW {
		size -= 4
	}
	return size
}

func drawGlyph(dst *image.RGBA, face *font.Face, gid font.GID, x, y, scale float64, c color.Color) {
	outline, ok := face.GlyphData(gid).(font.GlyphOutline)
	if !ok || len(outline.Segments) == 0 {
		return
	}
	b := dst.Bounds()
	r := vector.NewRasterizer(b.Dx(), b.Dy())
	px := func(p ot.SegmentPoint) (float32, float32) {
		return float32(x + float64(p.X)*scale), float32(y - float64(p.Y)*scale)
	}
	for _, s := range outline.Segments {
		switch s.Op {
		case ot.SegmentOpMoveTo:
			r.MoveTo(px(s.Args[0]))
		case ot.SegmentOpLineTo:
			r.LineTo(px(s.Args[0]))
		case ot.SegmentOpQuadTo:
			ax, ay := px(s.Args[0])
			bx, by := px(s.Args[1])
			r.QuadTo(ax, ay, bx, by)
		case ot.SegmentOpCubeTo:
			ax, ay := px(s.Args[0])
			bx, by := px(s.Args[1])
			cx, cy := px(s.Args[2])
			r.CubeTo(ax, ay, bx, by, cx, cy)
		}
	}
	r.ClosePath()
	r.Draw(dst, b, image.NewUniform(c), image.Point{})
}

func fillRect(dst *image.RGBA, x0, y0, x1, y1 float64, c color.Color) {
	draw.Draw(dst, image.Rect(int(x0), int(y0), int(x1), int(y1)), image.NewUniform(c), image.Point{}, draw.Over)
}

func withAlpha(c color.RGBA, a uint8) color.NRGBA { return color.NRGBA{c.R, c.G, c.B, a} }

// ---- card ----

const ogW, ogH = 1200, 630

func renderOGCard(w *store.Word, origin string) ([]byte, error) {
	if err := loadFaces(); err != nil {
		return nil, err
	}
	t := themeFor(w.CardColor)
	img := image.NewRGBA(image.Rect(0, 0, ogW, ogH))
	draw.Draw(img, img.Bounds(), image.NewUniform(t.bg), image.Point{}, draw.Src)

	pad := 64.0
	right := ogW - pad
	contentW := ogW - 2*pad

	// Brand, the only place the site name appears.
	mark := 56.0
	fillRect(img, right-mark, pad, right, pad+mark, t.mark)
	qw := lineWidth("ق", faceBlack, 38)
	drawLine(img, "ق", faceBlack, 38, right-(mark-qw)/2, pad+mark*0.74, t.markFg)
	drawLine(img, "قند پارسی", faceBold, 32, right-mark-16, pad+mark*0.7, t.fg)
	fillRect(img, pad, pad+mark+20, right, pad+mark+23, t.fg)

	// Footer: link on the left, call to action on the right.
	foot := float64(ogH) - pad + 6
	host := origin
	if u, err := url.Parse(origin); err == nil && u.Host != "" {
		host = u.Host
	}
	link := fmt.Sprintf("%s/w/%d", host, w.ID)
	lw := lineWidth(link, faceMed, 24)
	drawLine(img, link, faceMed, 24, pad+lw, foot, withAlpha(t.soft, 220))
	drawLine(img, "پیشنهاد بده، رأی بده", faceMed, 24, right, foot, withAlpha(t.soft, 220))

	y := pad + mark + 96
	// The loanword, struck through.
	drawLine(img, "به‌جای", faceBold, 28, right, y, withAlpha(t.soft, 230))
	y += 92
	termSize := fitSize(w.Term, faceBlack, 84, contentW*0.9, 36)
	tw := drawLine(img, w.Term, faceBlack, termSize, right, y, withAlpha(t.fg, 190))
	fillRect(img, right-tw-6, y-termSize*0.36, right+6, y-termSize*0.36+termSize/12, withAlpha(t.fg, 170))

	y += 70
	if w.Top != nil && w.Top.Text != "" {
		drawLine(img, "بگوییم:", faceBold, 28, right, y, withAlpha(t.soft, 230))
		y += 116
		size := fitSize(w.Top.Text, faceBlack, 112, contentW, 40)
		aw := lineWidth(w.Top.Text, faceBlack, size)
		fillRect(img, right-aw-16, y-size*0.32, right+16, y+size*0.02, withAlpha(t.accent, 90))
		drawLine(img, w.Top.Text, faceBlack, size, right, y, t.fg)
	} else {
		y += 60
		drawLine(img, "چه بگوییم؟ پیشنهادت را بنویس.", faceBold, 44, right, y, t.fg)
	}

	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// handleOGImage serves the word's card as PNG for link previews.
func (s *Server) handleOGImage(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	word, err := s.st.GetWord(r.Context(), id, 0, false)
	if err != nil {
		s.done(w, err)
		return
	}
	// Same inputs → same picture, so crawlers and browsers can revalidate cheaply.
	top := ""
	if word.Top != nil {
		top = word.Top.Text
	}
	sum := sha256.Sum256([]byte(fmt.Sprintf("v1|%s|%s|%s|%s", word.Term, top, word.CardColor, s.cfg.AppOrigin)))
	etag := `"` + hex.EncodeToString(sum[:8]) + `"`
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(304)
		return
	}
	b, err := renderOGCard(word, s.cfg.AppOrigin)
	if err != nil {
		s.internal(w, err)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "image/png")
	h.Set("Cache-Control", "public, max-age=600")
	h.Set("ETag", etag)
	h.Set("Content-Security-Policy", "default-src 'none'")
	w.Write(b)
}
