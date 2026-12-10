package demo

import "testing"

func TestEnabledOnlyLocalWithFlag(t *testing.T) {
	cases := []struct {
		name   string
		flag   string
		origin string
		secure bool
		want   bool
	}{
		{"local with flag", "1", "http://localhost:8080", false, true},
		{"no flag", "", "http://localhost:8080", false, false},
		{"flag other value", "true", "http://localhost:8080", false, false},
		{"live https origin", "1", "https://ghande.example", false, false},
		{"secure cookies", "1", "http://localhost:8080", true, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Setenv("DEMO_SEED", c.flag)
			if got := Enabled(c.origin, c.secure); got != c.want {
				t.Fatalf("Enabled(%q, %v) = %v, want %v", c.origin, c.secure, got, c.want)
			}
		})
	}
}
