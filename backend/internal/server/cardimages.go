package server

// Share-card background library. Staff with images.manage upload pictures;
// every upload is checked (type by content, size, pixel count), decoded and
// re-encoded as JPEG in three sizes, which drops EXIF/GPS and anything else
// that rode along in the file. Files live in Config.ImageDir (a volume),
// named by a random key, and are served with long-lived caching.

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	_ "image/png"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"unicode/utf8"

	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp"

	"github.com/ghandeparsi/api/cardbg"
	"github.com/ghandeparsi/api/internal/store"
)

const (
	maxImageBytes  = 12 << 20 // per file
	maxImagePixels = 30_000_000
	minImageSide   = 600
)

// Sizes written for every picture: long side in pixels (sm is the picker thumbnail).
var imageSizes = []struct {
	name    string
	long    int
	quality int
}{{"sm", 400, 80}, {"md", 1080, 84}, {"lg", 2400, 88}}

var (
	imageFileRe = regexp.MustCompile(`^[0-9a-f]{32}-(sm|md|lg)\.jpg$`)
	uploadMu    sync.Mutex // one decode at a time keeps memory use bounded
)

func (s *Server) imagePath(key, size string) string {
	return filepath.Join(s.cfg.ImageDir, key+"-"+size+".jpg")
}

// ---- public ----

func (s *Server) handleCardImages(w http.ResponseWriter, r *http.Request) {
	list, err := s.st.ListCardImages(r.Context(), false)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"images": list})
}

func (s *Server) handleCardImageFile(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("file")
	if !imageFileRe.MatchString(name) || s.cfg.ImageDir == "" {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	f, err := os.Open(filepath.Join(s.cfg.ImageDir, name))
	if err != nil {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		s.internal(w, err)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "image/jpeg")
	h.Set("Cache-Control", "public, max-age=31536000, immutable") // keys are never reused
	h.Set("Content-Security-Policy", "default-src 'none'")
	http.ServeContent(w, r, name, st.ModTime(), f)
}

// ---- staff ----

func (s *Server) handleAdminCardImages(w http.ResponseWriter, r *http.Request) {
	list, err := s.st.ListCardImages(r.Context(), true)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"images": list})
}

func (s *Server) handleAdminUploadCardImage(w http.ResponseWriter, r *http.Request) {
	if s.cfg.ImageDir == "" {
		writeErr(w, 503, "پوشه‌ی تصویرها تنظیم نشده (IMAGE_DIR)")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxImageBytes+64<<10)
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		writeErr(w, 413, "فایل بزرگ‌تر از ۱۲ مگابایت است")
		return
	}
	defer r.MultipartForm.RemoveAll()
	file, _, err := r.FormFile("file")
	if err != nil {
		writeErr(w, 400, "فایلی فرستاده نشد")
		return
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, maxImageBytes+1))
	if err != nil || len(raw) > maxImageBytes {
		writeErr(w, 413, "فایل بزرگ‌تر از ۱۲ مگابایت است")
		return
	}
	meta := store.CardImage{
		Title:    clip(strings.TrimSpace(r.FormValue("title")), 80),
		Category: clip(strings.TrimSpace(r.FormValue("category")), 40),
		Tags:     cleanTags(strings.Split(r.FormValue("tags"), ",")),
	}

	img, err := decodeUpload(raw)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	key, err := randomKey()
	if err != nil {
		s.internal(w, err)
		return
	}
	if err := s.writeVariants(key, img); err != nil {
		s.removeImageFiles(key)
		s.internal(w, err)
		return
	}
	b := img.Bounds()
	meta.Key, meta.Width, meta.Height, meta.Tone = key, b.Dx(), b.Dy(), toneOf(img)
	id, err := s.st.AddCardImage(r.Context(), meta, currentUser(r).ID)
	if err != nil {
		s.removeImageFiles(key)
		s.internal(w, err)
		return
	}
	s.audit(r, "image.upload", "image", id, meta.Title)
	c, err := s.st.CardImageByID(r.Context(), id)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, 201, c)
}

func (s *Server) handleAdminEditCardImage(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	var e store.CardImageEdit
	if !readJSON(w, r, &e) {
		return
	}
	if e.Title != nil {
		v := clip(strings.TrimSpace(*e.Title), 80)
		e.Title = &v
	}
	if e.Category != nil {
		v := clip(strings.TrimSpace(*e.Category), 40)
		e.Category = &v
	}
	if e.Tags != nil {
		v := cleanTags(*e.Tags)
		e.Tags = &v
	}
	if e.Tone != nil && *e.Tone != "dark" && *e.Tone != "light" {
		writeErr(w, 400, "رنگ متن نامعتبر است")
		return
	}
	if e.Inset != nil && (*e.Inset < 0 || *e.Inset > 0.25) {
		writeErr(w, 400, "فاصله از لبه باید بین ۰ و ۰٫۲۵ باشد")
		return
	}
	for _, f := range []*float32{e.FocusX, e.FocusY, e.Veil} {
		if f != nil && (*f < 0 || *f > 1 || math.IsNaN(float64(*f))) {
			writeErr(w, 400, "عدد باید بین ۰ و ۱ باشد")
			return
		}
	}
	err := s.st.EditCardImage(r.Context(), id, e)
	if err == nil {
		s.audit(r, "image.edit", "image", id, "")
	}
	s.done(w, err)
}

func (s *Server) handleAdminOrderCardImages(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDs []int64 `json:"ids"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if len(req.IDs) > 2000 {
		writeErr(w, 400, "فهرست خیلی بلند است")
		return
	}
	err := s.st.ReorderCardImages(r.Context(), req.IDs)
	if err == nil {
		s.audit(r, "image.order", "image", 0, "")
	}
	s.done(w, err)
}

func (s *Server) handleAdminDeleteCardImage(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "پیدا نشد")
		return
	}
	key, err := s.st.DeleteCardImage(r.Context(), id)
	if err == nil {
		s.removeImageFiles(key)
		s.audit(r, "image.delete", "image", id, "")
	}
	s.done(w, err)
}

// ---- processing ----

func decodeUpload(raw []byte) (image.Image, error) {
	switch http.DetectContentType(raw) {
	case "image/jpeg", "image/png", "image/webp":
	default:
		return nil, errors.New("فقط JPEG، PNG یا WebP")
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, errors.New("این فایل تصویر سالمی نیست")
	}
	if cfg.Width*cfg.Height > maxImagePixels || cfg.Width > 12000 || cfg.Height > 12000 {
		return nil, errors.New("تصویر بیش از حد بزرگ است (حداکثر ۳۰ مگاپیکسل)")
	}
	if min(cfg.Width, cfg.Height) < minImageSide {
		return nil, fmt.Errorf("ضلع کوتاه تصویر دست‌کم %d پیکسل باشد", minImageSide)
	}
	uploadMu.Lock()
	defer uploadMu.Unlock()
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, errors.New("این فایل تصویر سالمی نیست")
	}
	// Flatten onto white (drops transparency) and apply the camera's rotation,
	// since the re-encoded file carries no EXIF.
	b := img.Bounds()
	flat := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	xdraw.Draw(flat, flat.Bounds(), image.NewUniform(color.White), image.Point{}, xdraw.Src)
	xdraw.Draw(flat, flat.Bounds(), img, b.Min, xdraw.Over)
	return orient(flat, exifOrientation(raw)), nil
}

func (s *Server) writeVariants(key string, img image.Image) error {
	b := img.Bounds()
	for _, sz := range imageSizes {
		scale := math.Min(1, float64(sz.long)/float64(max(b.Dx(), b.Dy())))
		dw, dh := max(1, int(math.Round(float64(b.Dx())*scale))), max(1, int(math.Round(float64(b.Dy())*scale)))
		var out image.Image = img
		if scale < 1 {
			dst := image.NewRGBA(image.Rect(0, 0, dw, dh))
			xdraw.CatmullRom.Scale(dst, dst.Bounds(), img, b, xdraw.Src, nil)
			out = dst
		}
		var buf bytes.Buffer
		if err := jpeg.Encode(&buf, out, &jpeg.Options{Quality: sz.quality}); err != nil {
			return err
		}
		path := s.imagePath(key, sz.name)
		tmp := path + ".tmp"
		if err := os.WriteFile(tmp, buf.Bytes(), 0o644); err != nil {
			return err
		}
		if err := os.Rename(tmp, path); err != nil {
			return err
		}
	}
	return nil
}

func (s *Server) removeImageFiles(key string) {
	for _, sz := range imageSizes {
		os.Remove(s.imagePath(key, sz.name))
	}
}

// toneOf guesses which text colour reads on the picture: "dark" pictures get
// light text. Staff can override it in the panel.
func toneOf(img image.Image) string {
	b := img.Bounds()
	var sum float64
	var n int
	step := max(1, max(b.Dx(), b.Dy())/200)
	for y := b.Min.Y; y < b.Max.Y; y += step {
		for x := b.Min.X; x < b.Max.X; x += step {
			r, g, bl, _ := img.At(x, y).RGBA()
			sum += (0.2126*float64(r) + 0.7152*float64(g) + 0.0722*float64(bl)) / 65535
			n++
		}
	}
	if n > 0 && sum/float64(n) > 0.6 {
		return "light"
	}
	return "dark"
}

func randomKey() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func clip(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

func cleanTags(in []string) []string {
	out := []string{}
	seen := map[string]bool{}
	for _, t := range in {
		t = clip(strings.TrimSpace(t), 30)
		if t == "" || seen[t] {
			continue
		}
		seen[t] = true
		out = append(out, t)
		if len(out) == 12 {
			break
		}
	}
	return out
}

// exifOrientation reads the Orientation tag (1–8) of a JPEG; 1 if absent.
func exifOrientation(b []byte) int {
	if len(b) < 4 || b[0] != 0xFF || b[1] != 0xD8 {
		return 1
	}
	for i := 2; i+4 <= len(b); {
		if b[i] != 0xFF {
			return 1
		}
		marker := b[i+1]
		size := int(binary.BigEndian.Uint16(b[i+2:]))
		if marker == 0xDA || size < 2 || i+2+size > len(b) {
			return 1
		}
		seg := b[i+4 : i+2+size]
		if marker == 0xE1 && len(seg) > 14 && string(seg[:6]) == "Exif\x00\x00" {
			t := seg[6:]
			var bo binary.ByteOrder
			switch string(t[:2]) {
			case "II":
				bo = binary.LittleEndian
			case "MM":
				bo = binary.BigEndian
			default:
				return 1
			}
			off := int(bo.Uint32(t[4:]))
			if off+2 > len(t) {
				return 1
			}
			n := int(bo.Uint16(t[off:]))
			for k := 0; k < n; k++ {
				e := off + 2 + k*12
				if e+12 > len(t) {
					return 1
				}
				if bo.Uint16(t[e:]) == 0x0112 {
					if v := int(bo.Uint16(t[e+8:])); v >= 1 && v <= 8 {
						return v
					}
					return 1
				}
			}
			return 1
		}
		i += 2 + size
	}
	return 1
}

// orient turns the picture upright for EXIF orientations 2–8.
func orient(src *image.RGBA, o int) *image.RGBA {
	if o <= 1 || o > 8 {
		return src
	}
	w, h := src.Bounds().Dx(), src.Bounds().Dy()
	swap := o >= 5
	dw, dh := w, h
	if swap {
		dw, dh = h, w
	}
	dst := image.NewRGBA(image.Rect(0, 0, dw, dh))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			var nx, ny int
			switch o {
			case 2:
				nx, ny = w-1-x, y
			case 3:
				nx, ny = w-1-x, h-1-y
			case 4:
				nx, ny = x, h-1-y
			case 5:
				nx, ny = y, x
			case 6:
				nx, ny = h-1-y, x
			case 7:
				nx, ny = h-1-y, w-1-x
			case 8:
				nx, ny = y, w-1-x
			}
			dst.SetRGBA(nx, ny, src.RGBAAt(x, y))
		}
	}
	return dst
}

// ImportItem is one picture to add from the command line. Empty fields keep
// the defaults an upload would get (tone is measured, veil 0.5, focus centre).
type ImportItem struct {
	File     string   `json:"file"`
	Title    string   `json:"title"`
	Category string   `json:"category"`
	Tags     []string `json:"tags"`
	Tone     string   `json:"tone"`
	Veil     float32  `json:"veil"`
	FocusX   float32  `json:"focusX"`
	FocusY   float32  `json:"focusY"`
	Inset    float32  `json:"inset"`
	Raw      []byte   `json:"-"` // file bytes; when set, File is only a name
}

// ImportCardImages adds picture files to the library from the command line,
// with the same checks and re-encoding as uploads:
//
//	api card-images-import <category> <file>...
//	api card-images-import manifest.json   (array of ImportItem; files relative to it)
func ImportCardImages(ctx context.Context, st *store.Store, dir string, items []ImportItem) (int, error) {
	if dir == "" {
		return 0, errors.New("IMAGE_DIR is not set")
	}
	s := &Server{cfg: Config{ImageDir: dir}, st: st}
	added := 0
	for _, it := range items {
		raw, err := it.Raw, error(nil)
		if raw == nil {
			raw, err = os.ReadFile(it.File)
		}
		if err == nil && len(raw) > maxImageBytes {
			err = errors.New("larger than 12 MB")
		}
		var img image.Image
		if err == nil {
			img, err = decodeUpload(raw)
		}
		if err == nil && it.Tone != "" && it.Tone != "dark" && it.Tone != "light" {
			err = errors.New("tone must be dark or light")
		}
		if err == nil && (it.Veil < 0 || it.Veil > 1 || it.FocusX < 0 || it.FocusX > 1 || it.FocusY < 0 || it.FocusY > 1 || it.Inset < 0 || it.Inset > 0.25) {
			err = errors.New("veil and focus must be between 0 and 1")
		}
		if err != nil {
			fmt.Fprintf(os.Stderr, "skipped %s: %v\n", it.File, err)
			continue
		}
		key, err := randomKey()
		if err != nil {
			return added, err
		}
		if err := s.writeVariants(key, img); err != nil {
			s.removeImageFiles(key)
			return added, err
		}
		b := img.Bounds()
		title := it.Title
		if title == "" {
			title = strings.TrimSuffix(filepath.Base(it.File), filepath.Ext(it.File))
		}
		tone := it.Tone
		if tone == "" {
			tone = toneOf(img)
		}
		meta := store.CardImage{Key: key, Title: clip(title, 80), Category: clip(it.Category, 40), Tags: cleanTags(it.Tags),
			Width: b.Dx(), Height: b.Dy(), Tone: tone, Veil: it.Veil, FocusX: it.FocusX, FocusY: it.FocusY, Inset: it.Inset}
		if _, err := st.AddCardImage(ctx, meta, 0); err != nil {
			s.removeImageFiles(key)
			return added, err
		}
		added++
	}
	return added, nil
}

// builtinSeededKey marks that the built-in pictures were added to this
// database, so pictures staff delete on purpose don't come back on restart.
const builtinSeededKey = "cardimages.builtin_seeded"

// SeedBuiltinCardImages adds the pictures embedded in the binary (package
// cardbg) to the library. With force=false it runs once per database and only
// when the library is empty; force=true (CLI) adds them again regardless.
func SeedBuiltinCardImages(ctx context.Context, st *store.Store, dir string, force bool) (int, error) {
	if dir == "" {
		return 0, nil
	}
	if !force {
		if _, done, err := st.Setting(ctx, builtinSeededKey); err != nil || done {
			return 0, err
		}
		have, err := st.ListCardImages(ctx, true)
		if err != nil {
			return 0, err
		}
		if len(have) > 0 {
			return 0, st.SetSetting(ctx, builtinSeededKey, "skipped")
		}
	}
	all, err := cardbg.All()
	if err != nil {
		return 0, err
	}
	items := make([]ImportItem, 0, len(all))
	for _, b := range all {
		items = append(items, ImportItem{File: b.File, Title: b.Title, Category: b.Category, Tags: b.Tags,
			Tone: b.Tone, Veil: b.Veil, Inset: b.Inset, FocusX: 0.5, FocusY: 0.5, Raw: b.Raw})
	}
	n, err := ImportCardImages(ctx, st, dir, items)
	if err != nil {
		return n, err
	}
	return n, st.SetSetting(ctx, builtinSeededKey, "yes")
}
