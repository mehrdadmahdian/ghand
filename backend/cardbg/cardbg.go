// Package cardbg holds the built-in share-card pictures (made with ChatGPT for
// قند پارسی). They are embedded in the api binary so a fresh or wiped database
// still gets a full picture library: on start the server adds them once.
package cardbg

import (
	"embed"
	"encoding/json"
)

//go:embed manifest.json *.webp
var files embed.FS

// Item is one entry of manifest.json.
type Item struct {
	File     string   `json:"file"`
	Title    string   `json:"title"`
	Category string   `json:"category"`
	Tags     []string `json:"tags"`
	Tone     string   `json:"tone"`
	Veil     float32  `json:"veil"`
	Inset    float32  `json:"inset"`
	Raw      []byte   `json:"-"`
}

// All returns every built-in picture with its file bytes, in manifest order.
func All() ([]Item, error) {
	raw, err := files.ReadFile("manifest.json")
	if err != nil {
		return nil, err
	}
	var items []Item
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].Raw, err = files.ReadFile(items[i].File); err != nil {
			return nil, err
		}
	}
	return items, nil
}
