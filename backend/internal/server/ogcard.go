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
	"image/jpeg"
	"image/png"
	"net/http"
	"net/url"
	"os"
	"sync"
	"unicode"

	"github.com/go-text/typesetting/di"
	"github.com/go-text/typesetting/font"
	ot "github.com/go-text/typesetting/font/opentype"
	"github.com/go-text/typesetting/language"
	"github.com/go-text/typesetting/shaping"
	xdraw "golang.org/x/image/draw"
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
	if hexColorRe.MatchString(key) {
		c := rgb(key, 255)
		if 0.2126*float64(c.R)+0.7152*float64(c.G)+0.0722*float64(c.B) < 150 {
			return dark(key, "#e28060")
		}
		return light(key)
	}
	switch key {
	case "kahgel":
		return light("#cdb894")
	case "white":
		return light("#ffffff")
	case "stone":
		return light("#d8d6d0")
	case "saffron":
		t := light("#e3a72f")
		t.accent = rgb("#1c1a16", 255)
		return t
	case "gold":
		return light("#e2c46b")
	case "pistachio":
		return light("#bfd48a")
	case "sky":
		return light("#a9cbe3")
	case "rose":
		return light("#e9bdb5")
	case "ink":
		return dark("#1c1a16", "#b8432a")
	case "red":
		return dark("#b8432a", "#1c1a16")
	case "orange":
		return dark("#d0612a", "#1c1a16")
	case "lapis":
		return dark("#203048", "#e28060")
	case "olive":
		return dark("#4a5436", "#e28060")
	case "pomegranate":
		return dark("#8c1f2e", "#e28060")
	case "cobalt":
		return dark("#1f4aa8", "#e28060")
	case "turquoise":
		return dark("#1e7f7a", "#e28060")
	case "forest":
		return dark("#0f3d1f", "#e28060")
	case "walnut":
		return dark("#5a3a22", "#e28060")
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

// ogPhoto is a library picture used as the card's ground.
type ogPhoto struct {
	id             int64
	img            image.Image
	tone           string // "dark" (light text) or "light"
	veil           float64
	inset          float64 // extra margin, share of the short side
	focusX, focusY float64
}

func renderOGCard(w *store.Word, origin string, photo *ogPhoto) ([]byte, error) {
	if err := loadFaces(); err != nil {
		return nil, err
	}
	t := themeFor(w.CardColor)
	img := image.NewRGBA(image.Rect(0, 0, ogW, ogH))
	draw.Draw(img, img.Bounds(), image.NewUniform(t.bg), image.Point{}, draw.Src)
	if photo != nil {
		t = drawPhotoGround(img, photo)
	}

	pad := 64.0
	if photo != nil {
		pad += photo.inset * ogH
	}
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
	// The loanword is the biggest thing on the card; the suggestion answers it.
	if !w.NoNeed {
		drawLine(img, "به‌جای", faceBold, 28, right, y, withAlpha(t.soft, 230))
	}
	y += 116
	termSize := fitSize(w.Term, faceBlack, 120, contentW, 40)
	drawLine(img, w.Term, faceBlack, termSize, right, y, t.fg)

	y += 62
	if w.NoNeed {
		y += 60
		drawLine(img, "نیازی به جایگزین نیست", faceBold, 48, right, y, withAlpha(t.soft, 240))
	} else if w.Top != nil && w.Top.Text != "" {
		drawLine(img, "بگوییم:", faceBold, 28, right, y, withAlpha(t.soft, 230))
		y += 88
		size := fitSize(w.Top.Text, faceBold, 76, contentW, 32)
		aw := lineWidth(w.Top.Text, faceBold, size)
		fillRect(img, right-aw-16, y-size*0.32, right+16, y+size*0.02, withAlpha(t.accent, 90))
		drawLine(img, w.Top.Text, faceBold, size, right, y, t.fg)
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

// drawPhotoGround covers dst with the picture (cropped around its focus
// point), lays a scrim over it so text reads, and returns matching colours.
func drawPhotoGround(dst *image.RGBA, p *ogPhoto) cardTheme {
	coverInto(dst, p.img, p.focusX, p.focusY)
	b := dst.Bounds()
	light := p.tone == "light"
	for y := 0; y < b.Dy(); y++ {
		// Stronger towards the bottom, where the words sit.
		a := min(0.92, (0.42+0.3*float64(y)/float64(b.Dy()))*p.veil*2)
		var c color.NRGBA
		if light {
			c = color.NRGBA{250, 248, 243, uint8(a * 0.85 * 255)}
		} else {
			c = color.NRGBA{18, 16, 13, uint8(a * 255)}
		}
		draw.Draw(dst, image.Rect(0, y, b.Dx(), y+1), image.NewUniform(c), image.Point{}, draw.Over)
	}
	if light {
		return cardTheme{fg: rgb("#1c1a16", 255), soft: rgb("#3a352f", 255), accent: rgb("#b8432a", 255), mark: rgb("#1c1a16", 255), markFg: rgb("#f2ede3", 255)}
	}
	return cardTheme{fg: rgb("#ffffff", 255), soft: rgb("#ece6da", 255), accent: rgb("#e28060", 255), mark: rgb("#f2ede3", 255), markFg: rgb("#1c1a16", 255)}
}

// coverInto scales src to cover dst, keeping the focus point (0..1) in view.
func coverInto(dst *image.RGBA, src image.Image, fx, fy float64) {
	sb, db := src.Bounds(), dst.Bounds()
	scale := max(float64(db.Dx())/float64(sb.Dx()), float64(db.Dy())/float64(sb.Dy()))
	cw, ch := float64(db.Dx())/scale, float64(db.Dy())/scale // crop size in source pixels
	x0 := clamp(fx*float64(sb.Dx())-cw/2, 0, float64(sb.Dx())-cw)
	y0 := clamp(fy*float64(sb.Dy())-ch/2, 0, float64(sb.Dy())-ch)
	crop := image.Rect(sb.Min.X+int(x0), sb.Min.Y+int(y0), sb.Min.X+int(x0+cw), sb.Min.Y+int(y0+ch))
	xdraw.ApproxBiLinear.Scale(dst, db, src, crop, draw.Src, nil)
}

func clamp(v, lo, hi float64) float64 { return max(lo, min(v, hi)) }

// handleOGImage serves the word's card as PNG for link previews.
func (s *Server) handleOGImage(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	word, err := s.st.GetWord(r.Context(), id, 0, false)
	if err == nil && word.Adult {
		err = store.ErrNotFound // no picture of an 18+ word for link previews
	}
	if err != nil {
		s.done(w, err)
		return
	}
	s.hideAdultSuggestions(r, word)
	// Same inputs → same picture, so crawlers and browsers can revalidate cheaply.
	top := ""
	if word.Top != nil {
		top = word.Top.Text
	}
	photo := s.ogPhotoFor(r, word)
	photoKey := ""
	if photo != nil {
		photoKey = fmt.Sprintf("%v|%s|%.3f|%.3f", photo.id, photo.tone, photo.focusX, photo.focusY) + fmt.Sprintf("|%.2f|%.2f", photo.veil, photo.inset)
	}
	sum := sha256.Sum256([]byte(fmt.Sprintf("v4|%s|%s|%v|%s|%s|%s", word.Term, top, word.NoNeed, word.CardColor, photoKey, s.cfg.AppOrigin)))
	etag := `"` + hex.EncodeToString(sum[:8]) + `"`
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(304)
		return
	}
	b, err := renderOGCard(word, s.cfg.AppOrigin, photo)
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

// ogPhotoFor loads the word's library picture (medium size): the one its
// owner picked, or, for a word whose look was never changed, the same default
// picture the share sheet opens with (see defaultCardImage in share.jsx).
func (s *Server) ogPhotoFor(r *http.Request, word *store.Word) *ogPhoto {
	if s.cfg.ImageDir == "" {
		return nil
	}
	var ci *store.CardImage
	if word.CardImage != nil {
		c, err := s.st.CardImageByID(r.Context(), *word.CardImage)
		if err != nil || c.Hidden {
			return nil
		}
		ci = c
	} else if hasDefaultLook(word) {
		list, err := s.st.ListCardImages(r.Context(), false)
		if err != nil || len(list) == 0 {
			return nil
		}
		ci = &list[int(word.ID%int64(len(list)))]
	} else {
		return nil
	}
	f, err := os.Open(s.imagePath(ci.Key, "md"))
	if err != nil {
		return nil
	}
	defer f.Close()
	img, err := jpeg.Decode(f)
	if err != nil {
		return nil
	}
	return &ogPhoto{id: ci.ID, img: img, tone: ci.Tone, focusX: float64(ci.FocusX), focusY: float64(ci.FocusY), veil: float64(ci.Veil), inset: float64(ci.Inset)}
}

// hasDefaultLook: no colour or picture was ever saved for the word's share
// card, so it gets a picture from the library by default. A saved "paper"
// stays plain paper.
func hasDefaultLook(w *store.Word) bool {
	return w.CardImage == nil && w.CardColor == ""
}
