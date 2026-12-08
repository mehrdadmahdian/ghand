package server

import (
	"os"
	"testing"

	"github.com/ghandeparsi/api/internal/store"
)

func TestRenderOGCard(t *testing.T) {
	for i, w := range []store.Word{
		{ID: 12, Term: "فیدبک", Top: &store.TopAlt{Text: "بازخورد"}},
		{ID: 63, Term: "شارژ (ساختمان)", Top: &store.TopAlt{Text: "هزینه‌ی ماهانه"}, CardColor: "red"},
		{ID: 7, Term: "pst", CardColor: "lapis"},
	} {
		b, err := renderOGCard(&w, "https://ghandeparsi.ir", nil)
		if err != nil {
			t.Fatal(err)
		}
		if dir := os.Getenv("OG_OUT"); dir != "" {
			os.WriteFile(dir+"/og"+string(rune('0'+i))+".png", b, 0o644)
		}
	}
}
