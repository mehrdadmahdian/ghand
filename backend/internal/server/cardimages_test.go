package server

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"github.com/ghandeparsi/api/internal/store"
)

func testPNG(w, h int, c color.Color) []byte {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, c)
		}
	}
	var buf bytes.Buffer
	png.Encode(&buf, img)
	return buf.Bytes()
}

func TestDecodeUploadRejects(t *testing.T) {
	if _, err := decodeUpload([]byte("<svg xmlns='http://www.w3.org/2000/svg'></svg>")); err == nil {
		t.Fatal("svg accepted")
	}
	if _, err := decodeUpload([]byte("GIF89a......")); err == nil {
		t.Fatal("gif accepted")
	}
	if _, err := decodeUpload(testPNG(500, 900, color.White)); err == nil {
		t.Fatal("too small accepted")
	}
	// A PNG header that claims a huge size must be refused before decoding.
	raw := testPNG(700, 700, color.White)
	raw[16], raw[17], raw[18], raw[19] = 0, 0, 0x4e, 0x20 // width 20000
	if _, err := decodeUpload(raw); err == nil {
		t.Fatal("huge accepted")
	}
}

func TestVariantsAndTone(t *testing.T) {
	dir := t.TempDir()
	s := &Server{cfg: Config{ImageDir: dir}}
	img, err := decodeUpload(testPNG(3000, 2000, color.RGBA{20, 30, 60, 255}))
	if err != nil {
		t.Fatal(err)
	}
	if toneOf(img) != "dark" {
		t.Fatal("dark picture not dark")
	}
	light, _ := decodeUpload(testPNG(800, 800, color.RGBA{240, 235, 220, 255}))
	if toneOf(light) != "light" {
		t.Fatal("light picture not light")
	}
	key, _ := randomKey()
	if err := s.writeVariants(key, img); err != nil {
		t.Fatal(err)
	}
	want := map[string]int{"sm": 400, "md": 1080, "lg": 2400}
	for name, long := range want {
		f, err := os.Open(filepath.Join(dir, key+"-"+name+".jpg"))
		if err != nil {
			t.Fatal(err)
		}
		cfg, err := jpeg.DecodeConfig(f)
		f.Close()
		if err != nil || cfg.Width != long {
			t.Fatalf("%s: %dx%d %v", name, cfg.Width, cfg.Height, err)
		}
		if !imageFileRe.MatchString(key + "-" + name + ".jpg") {
			t.Fatal("served name does not match")
		}
	}
	s.removeImageFiles(key)
	if m, _ := filepath.Glob(filepath.Join(dir, "*")); len(m) != 0 {
		t.Fatal("files left", m)
	}
}

func TestOrientation(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 3, 2))
	src.Set(0, 0, color.RGBA{255, 0, 0, 255})
	out := orient(src, 6) // rotate 90° clockwise
	if out.Bounds().Dx() != 2 || out.Bounds().Dy() != 3 {
		t.Fatal("size", out.Bounds())
	}
	if out.RGBAAt(1, 0).R != 255 {
		t.Fatal("top-left should move to top-right")
	}
	// Minimal JPEG with an EXIF orientation 6 tag.
	exif := []byte{0xFF, 0xD8, 0xFF, 0xE1, 0, 34, 'E', 'x', 'i', 'f', 0, 0,
		'M', 'M', 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0xFF, 0xDA}
	if o := exifOrientation(exif); o != 6 {
		t.Fatal("orientation", o)
	}
}

func TestOGCardWithPhoto(t *testing.T) {
	img, _ := decodeUpload(testPNG(1024, 1536, color.RGBA{30, 60, 90, 255}))
	w := store.Word{ID: 3, Term: "فیدبک", Top: &store.TopAlt{Text: "بازخورد"}}
	for _, tone := range []string{"dark", "light"} {
		b, err := renderOGCard(&w, "https://example.org", &ogPhoto{img: img, tone: tone, focusX: 0.5, focusY: 0.3, veil: 0.5})
		if err != nil || len(b) == 0 {
			t.Fatal(err)
		}
	}
}
