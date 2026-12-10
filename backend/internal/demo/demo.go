// Package demo fills a LOCAL database with fake accounts, votes and optional
// words so the site can be tried with a crowd. DEMO DATA ONLY: every row it
// writes is marked is_demo and Wipe removes all of them. main refuses to run it
// unless DEMO_SEED=1 is set and the site is not served over https.
package demo

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"math/rand/v2"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var firstNames = [][2]string{
	{"علی", "ali"}, {"مریم", "maryam"}, {"رضا", "reza"}, {"سارا", "sara"}, {"محمد", "mohammad"},
	{"زهرا", "zahra"}, {"حسین", "hossein"}, {"نگار", "negar"}, {"امیر", "amir"}, {"فاطمه", "fatemeh"},
	{"مهدی", "mahdi"}, {"نازنین", "nazanin"}, {"آرش", "arash"}, {"لیلا", "leila"}, {"کاوه", "kaveh"},
	{"شیرین", "shirin"}, {"بهرام", "bahram"}, {"پریسا", "parisa"}, {"سینا", "sina"}, {"الهام", "elham"},
	{"پویا", "pouya"}, {"مهسا", "mahsa"}, {"بابک", "babak"}, {"ترانه", "taraneh"}, {"کیان", "kian"},
	{"یاسمن", "yasaman"}, {"فرهاد", "farhad"}, {"آیدا", "aida"}, {"نیما", "nima"}, {"هستی", "hasti"},
	{"سهراب", "sohrab"}, {"رویا", "roya"}, {"مازیار", "maziar"}, {"بهاره", "bahareh"}, {"آرمان", "arman"},
	{"سپیده", "sepideh"}, {"داریوش", "dariush"}, {"غزل", "ghazal"}, {"پدرام", "pedram"}, {"مینا", "mina"},
	{"ساسان", "sasan"}, {"نرگس", "narges"}, {"شهاب", "shahab"}, {"آناهیتا", "anahita"}, {"هومن", "hooman"},
	{"تینا", "tina"}, {"رامین", "ramin"}, {"کیمیا", "kimia"}, {"مهرداد", "mehrdad"}, {"ستاره", "setareh"},
}

var lastNames = [][2]string{
	{"احمدی", "ahmadi"}, {"محمدی", "mohammadi"}, {"حسینی", "hosseini"}, {"رضایی", "rezaei"}, {"کریمی", "karimi"},
	{"موسوی", "mousavi"}, {"جعفری", "jafari"}, {"صادقی", "sadeghi"}, {"رحیمی", "rahimi"}, {"نوری", "nouri"},
	{"کاظمی", "kazemi"}, {"تهرانی", "tehrani"}, {"شیرازی", "shirazi"}, {"اصفهانی", "esfahani"}, {"تبریزی", "tabrizi"},
	{"قاسمی", "ghasemi"}, {"یزدانی", "yazdani"}, {"فرهادی", "farhadi"}, {"سلطانی", "soltani"}, {"اکبری", "akbari"},
	{"مرادی", "moradi"}, {"باقری", "bagheri"}, {"عباسی", "abbasi"}, {"امینی", "amini"}, {"زارعی", "zarei"},
	{"پارسا", "parsa"}, {"نیک‌نام", "niknam"}, {"آزادی", "azadi"}, {"روشن", "roshan"}, {"بهرامی", "bahrami"},
}

// Word is the shape of an optional words file (DEMO_WORDS), e.g. from research.
type Word struct {
	Term        string   `json:"term"`
	Kind        string   `json:"kind"` // find | coin
	Context     string   `json:"context"`
	Suggestions []string `json:"suggestions"`
}

// Enabled reports whether demo tools may run at all: DEMO_SEED=1 and this is
// not a live site (no https origin, no secure cookies). The CLI and the admin
// panel both check it, so demo data can't be created on the real site.
func Enabled(appOrigin string, secureCookies bool) bool {
	return os.Getenv("DEMO_SEED") == "1" && !strings.HasPrefix(appOrigin, "https://") && !secureCookies
}

type Options struct {
	Users     int
	WordsFile string // optional JSON array of Word
	Seed      uint64
}

func Seed(ctx context.Context, db *pgxpool.Pool, o Options) error {
	r := rand.New(rand.NewPCG(o.Seed, o.Seed^0x9e3779b97f4a7c15))
	tx, err := db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// 1. Accounts: no password, no Google link, so nobody can sign in as them.
	var start int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM users WHERE is_demo`).Scan(&start); err != nil {
		return err
	}
	userIDs := []int64{}
	now := time.Now()
	for i := 0; i < o.Users; i++ {
		n := start + i + 1
		f := firstNames[r.IntN(len(firstNames))]
		l := lastNames[r.IntN(len(lastNames))]
		handle := fmt.Sprintf("%s_%s%d", f[1], l[1], n)
		created := now.Add(-time.Duration(r.IntN(60*24)) * time.Hour)
		var id int64
		err := tx.QueryRow(ctx, `INSERT INTO users (email, email_verified, username, display_name, created_at, is_demo)
			VALUES ($1, false, $2, $3, $4, true) RETURNING id`,
			fmt.Sprintf("demo%d@demo.invalid", n), handle, f[0]+" "+l[0], created).Scan(&id)
		if err != nil {
			return fmt.Errorf("user %d: %w", n, err)
		}
		userIDs = append(userIDs, id)
	}
	if len(userIDs) == 0 {
		return nil
	}

	// 2. Optional words with their suggestions, posted by demo accounts.
	if o.WordsFile != "" {
		raw, err := os.ReadFile(o.WordsFile)
		if err != nil {
			return err
		}
		var words []Word
		if err := json.Unmarshal(raw, &words); err != nil {
			return fmt.Errorf("%s: %w", o.WordsFile, err)
		}
		added := 0
		for _, w := range words {
			w.Term = strings.TrimSpace(w.Term)
			if w.Term == "" {
				continue
			}
			if w.Kind != "coin" {
				w.Kind = "find"
			}
			author := userIDs[r.IntN(len(userIDs))]
			created := now.Add(-time.Duration(r.IntN(45*24)) * time.Hour)
			var wid int64
			err := tx.QueryRow(ctx, `INSERT INTO words (term, context, kind, created_by, created_at, is_demo)
				VALUES ($1, $2, $3, $4, $5, true) ON CONFLICT DO NOTHING RETURNING id`,
				w.Term, w.Context, w.Kind, author, created).Scan(&wid)
			if err == pgx.ErrNoRows {
				if err := tx.QueryRow(ctx, `SELECT id FROM words WHERE lower(term) = lower($1)`, w.Term).Scan(&wid); err != nil {
					return err
				}
			} else if err != nil {
				return fmt.Errorf("word %q: %w", w.Term, err)
			} else {
				added++
			}
			for _, s := range w.Suggestions {
				if s = strings.TrimSpace(s); s == "" {
					continue
				}
				_, err := tx.Exec(ctx, `INSERT INTO suggestions (word_id, text, created_by, created_at, is_demo)
					VALUES ($1, $2, $3, $4, true) ON CONFLICT DO NOTHING`,
					wid, s, userIDs[r.IntN(len(userIDs))], created.Add(time.Duration(r.IntN(72))*time.Hour))
				if err != nil {
					return fmt.Errorf("suggestion %q: %w", s, err)
				}
			}
		}
		fmt.Printf("words: %d new from %s\n", added, o.WordsFile)
	}

	// 3. Votes on every visible word. Each word gets a popularity, each of its
	// suggestions a weight; voters mostly back one favourite and sometimes
	// vote another one down.
	rows, err := tx.Query(ctx, `SELECT w.id, s.id FROM words w JOIN suggestions s ON s.word_id = w.id
		WHERE w.hidden_at IS NULL ORDER BY w.id, s.id`)
	if err != nil {
		return err
	}
	bySugg := map[int64][]int64{}
	order := []int64{}
	for rows.Next() {
		var wid, sid int64
		if err := rows.Scan(&wid, &sid); err != nil {
			return err
		}
		if _, ok := bySugg[wid]; !ok {
			order = append(order, wid)
		}
		bySugg[wid] = append(bySugg[wid], sid)
	}
	rows.Close()

	var votes [][]any
	for _, wid := range order {
		sids := bySugg[wid]
		popularity := 0.05 + 0.6*math.Pow(r.Float64(), 1.6) // share of demo users who vote here
		weights := make([]float64, len(sids))
		total := 0.0
		for i := range weights {
			weights[i] = math.Pow(r.Float64(), 2) + 0.02
			total += weights[i]
		}
		pick := func() int {
			x := r.Float64() * total
			for i, wt := range weights {
				if x -= wt; x <= 0 {
					return i
				}
			}
			return len(weights) - 1
		}
		for _, uid := range userIDs {
			if r.Float64() > popularity {
				continue
			}
			fav := pick()
			at := now.Add(-time.Duration(r.IntN(30*24*60)) * time.Minute)
			votes = append(votes, []any{sids[fav], uid, int16(1), at})
			if len(sids) > 1 && r.Float64() < 0.18 {
				other := r.IntN(len(sids))
				if other != fav {
					votes = append(votes, []any{sids[other], uid, int16(-1), at})
				}
			}
		}
	}
	n, err := tx.CopyFrom(ctx, pgx.Identifier{"votes"}, []string{"suggestion_id", "user_id", "value", "created_at"}, pgx.CopyFromRows(votes))
	if err != nil {
		return fmt.Errorf("votes: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Printf("demo accounts: %d new; votes: %d on %d words\n", len(userIDs), n, len(order))
	return nil
}

// Wipe removes every demo row: words and suggestions first (their votes
// cascade), then the accounts (their remaining votes and sessions cascade).
func Wipe(ctx context.Context, db *pgxpool.Pool) error {
	tx, err := db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	w, err := tx.Exec(ctx, `DELETE FROM words WHERE is_demo`)
	if err != nil {
		return err
	}
	s, err := tx.Exec(ctx, `DELETE FROM suggestions WHERE is_demo`)
	if err != nil {
		return err
	}
	u, err := tx.Exec(ctx, `DELETE FROM users WHERE is_demo`)
	if err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Printf("removed demo data: %d words, %d suggestions, %d accounts\n", w.RowsAffected(), s.RowsAffected(), u.RowsAffected())
	return nil
}
