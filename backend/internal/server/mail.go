package server

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/base64"
	"fmt"
	"log/slog"
	"mime"
	"net"
	"net/smtp"
	"strings"
	"time"
)

// Mailer sends plain-text UTF-8 email over SMTP. With no host configured it
// only logs messages, which is handy in development.
type Mailer struct {
	Host, Port, User, Pass, From string
}

func (m *Mailer) Enabled() bool { return m != nil && m.Host != "" }

func (m *Mailer) Send(to, subject, body string, headers map[string]string) error {
	if !m.Enabled() {
		slog.Info("email (SMTP not configured, not sent)", "to", to, "subject", subject, "body", body)
		return nil
	}
	var msg bytes.Buffer
	fmt.Fprintf(&msg, "From: %s\r\nTo: %s\r\nSubject: %s\r\n", m.From, to, mime.BEncoding.Encode("utf-8", subject))
	fmt.Fprintf(&msg, "Date: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n", time.Now().Format(time.RFC1123Z))
	for k, v := range headers {
		fmt.Fprintf(&msg, "%s: %s\r\n", k, v)
	}
	msg.WriteString("\r\n")
	enc := base64.StdEncoding.EncodeToString([]byte(body))
	for len(enc) > 76 {
		msg.WriteString(enc[:76] + "\r\n")
		enc = enc[76:]
	}
	msg.WriteString(enc + "\r\n")

	addr := net.JoinHostPort(m.Host, m.Port)
	var auth smtp.Auth
	if m.User != "" {
		auth = smtp.PlainAuth("", m.User, m.Pass, m.Host)
	}
	from := m.From
	if i := strings.LastIndex(from, "<"); i >= 0 {
		from = strings.Trim(from[i:], "<> ")
	}
	if m.Port == "465" { // implicit TLS
		conn, err := tls.Dial("tcp", addr, &tls.Config{ServerName: m.Host})
		if err != nil {
			return err
		}
		c, err := smtp.NewClient(conn, m.Host)
		if err != nil {
			return err
		}
		defer c.Close()
		if auth != nil {
			if err := c.Auth(auth); err != nil {
				return err
			}
		}
		if err := c.Mail(from); err != nil {
			return err
		}
		if err := c.Rcpt(to); err != nil {
			return err
		}
		wc, err := c.Data()
		if err != nil {
			return err
		}
		if _, err := wc.Write(msg.Bytes()); err != nil {
			return err
		}
		if err := wc.Close(); err != nil {
			return err
		}
		return c.Quit()
	}
	// 587/25: smtp.SendMail upgrades with STARTTLS when the server offers it.
	return smtp.SendMail(addr, auth, from, []string{to}, msg.Bytes())
}

// RunDigest mails each confirmed subscriber the new words that still need
// votes, at most once per `every`.
func (s *Server) RunDigest(ctx context.Context, every time.Duration) {
	t := time.NewTicker(time.Hour)
	defer t.Stop()
	for {
		s.sendDigests(ctx, every)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func (s *Server) sendDigests(ctx context.Context, every time.Duration) {
	subs, err := s.st.DueSubscriptions(ctx, every)
	if err != nil {
		slog.Error("digest", "err", err)
		return
	}
	for _, sub := range subs {
		words, err := s.st.WordsNeedingVotes(ctx, sub.LastSentAt, 8)
		if err != nil {
			slog.Error("digest words", "err", err)
			return
		}
		if len(words) == 0 {
			continue // nothing new; try again next round
		}
		var b strings.Builder
		b.WriteString("سلام!\n\nاین واژه‌ها تازه اومدن وسط و هنوز رأی کم دارن:\n\n")
		for _, w := range words {
			kind := "دنبال معادلش هستیم"
			if w.Kind == "coin" {
				kind = "باید براش واژه بسازیم"
			}
			fmt.Fprintf(&b, "• %s (%s)\n  %s/w/%d\n\n", w.Term, kind, s.cfg.AppOrigin, w.ID)
		}
		unsub := fmt.Sprintf("%s/unsubscribe?token=%s", s.cfg.AppOrigin, sub.Token)
		fmt.Fprintf(&b, "یه سر بزن و رأیت رو بده 🙂\n\n—\nقند پارسی\nنمی‌خوای دیگه این ایمیل‌ها رو بگیری؟ %s\n", unsub)
		headers := map[string]string{
			"List-Unsubscribe":      fmt.Sprintf("<%s/api/unsubscribe?token=%s>", s.cfg.AppOrigin, sub.Token),
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		}
		subject := fmt.Sprintf("%s واژه‌ی تازه منتظر رأی توست", faDigits(len(words)))
		if err := s.cfg.Mailer.Send(sub.Email, subject, b.String(), headers); err != nil {
			slog.Error("digest send", "err", err)
			continue
		}
		s.st.MarkDigestSent(ctx, sub.ID)
	}
}
