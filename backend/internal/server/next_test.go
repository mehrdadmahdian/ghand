package server

import "testing"

func TestSafeNextPath(t *testing.T) {
	ok := []string{"/", "/w/12", "/w/12?m=3#s4"}
	bad := []string{"", "https://evil.example/", "//evil.example", "/\\evil", "w/12", "/x\r\nSet-Cookie: a", " /w/1"}
	for _, p := range ok {
		if safeNextPath(p) != p {
			t.Errorf("%q should be kept", p)
		}
	}
	for _, p := range bad {
		if safeNextPath(p) != "" {
			t.Errorf("%q should be refused", p)
		}
	}
}
