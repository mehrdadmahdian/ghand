import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, faNum } from '../api'
import { SubscribeBox, WordRow, WordTile } from '../components/ui'

const sorts = [
  { key: 'hot', label: 'داغ' },
  { key: 'new', label: 'تازه' },
  { key: 'top', label: 'پررأی' },
  { key: 'open', label: 'نیازمند رأی' },
]

const kinds = [
  { key: '', label: 'همه' },
  { key: 'find', label: 'معادل‌یابی' },
  { key: 'coin', label: 'واژه‌سازی' },
]

// Status filters, with counts from the server.
const filters = [
  { key: 'empty', label: 'بی‌پیشنهاد' },
  { key: 'noneed', label: 'جایگزین نمی‌خواهد' },
]

const DAY = 24 * 60 * 60 * 1000
const heat = (w) => w.voteCount + 3 * (w.recentVotes || 0)

// Tile size and badges for one loaded page: within each page the two
// hottest words get big tiles and the next four wide ones, so the grid keeps a
// rhythm while scrolling and earlier tiles never change size.
function layoutPage(words) {
  const byHeat = [...words].sort((a, b) => heat(b) - heat(a))
  const byRecent = [...words].sort((a, b) => (b.recentVotes || 0) - (a.recentVotes || 0))
  const out = {}
  for (const w of words) {
    const r = byHeat.indexOf(w)
    out[w.id] = {
      size: heat(w) === 0 ? 'n' : r < 2 ? 'xl' : r < 6 ? 'wide' : 'n',
      hot: byRecent.indexOf(w) < 3 && (w.recentVotes || 0) >= 3,
      fresh: Date.now() - new Date(w.createdAt).getTime() < 2 * DAY && w.voteCount < 20,
    }
  }
  return out
}

export default function Home() {
  const [sort, setSort] = useState('hot')
  const [view, setView] = useState(() => localStorage.getItem('homeView') || 'cards')
  const [layout, setLayout] = useState({})
  const sentinel = useRef(null)
  const loading = useRef(false)
  useEffect(() => { localStorage.setItem('homeView', view) }, [view])
  const [kind, setKind] = useState('')
  const [filter, setFilter] = useState('')
  const [counts, setCounts] = useState(null)
  const [q, setQ] = useState('')
  // The category lives in the address (/?cat=medicine) so it can be linked.
  const [params, setParams] = useSearchParams()
  const cat = params.get('cat') || ''
  const setCat = (slug) => setParams(slug ? { cat: slug } : {}, { replace: true })
  const [cats, setCats] = useState([])
  useEffect(() => { api.categories().then((d) => setCats(d.categories)).catch(() => {}) }, [])
  const [words, setWords] = useState(null)
  // When a search finds nothing, offer close spellings (launch item 16).
  const [near, setNear] = useState([])
  useEffect(() => {
    if (!q.trim() || words === null || words.length > 0) { setNear([]); return }
    let live = true
    const t = setTimeout(() => api.nearWords(q).then((d) => live && setNear(d.words)).catch(() => {}), 200)
    return () => { live = false; clearTimeout(t) }
  }, [q, words])
  const [more, setMore] = useState(false)
  const timer = useRef()

  useEffect(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      api.words({ sort, q, kind, filter, cat }).then((d) => {
        if (d.counts) setCounts(d.counts)
        setLayout(layoutPage(d.words))
        setWords(d.words)
        setMore(d.words.length === 20)
      }).catch(() => setWords([]))
    }, q ? 250 : 0)
    return () => clearTimeout(timer.current)
  }, [sort, q, kind, filter, cat])

  async function loadMore() {
    if (loading.current || !words) return
    loading.current = true
    try {
      const d = await api.words({ sort, q, kind, filter, cat, offset: words.length })
      setLayout((l) => ({ ...l, ...layoutPage(d.words) }))
      setWords((w) => [...w, ...d.words])
      setMore(d.words.length === 20)
    } finally {
      loading.current = false
    }
  }

  // Keep loading while the end of the list is near the screen.
  useEffect(() => {
    if (!more || !sentinel.current) return
    const io = new IntersectionObserver((es) => es[0].isIntersecting && loadMore(), { rootMargin: '600px' })
    io.observe(sentinel.current)
    return () => io.disconnect()
  })

  return (
    <>
      <section className="hm-head">
        <h1>به‌جای واژه‌ی بیگانه چه بگوییم؟</h1>
        <p className="hm-lead">برای واژه‌های فرنگی رایج، معادل فارسی پیدا می‌کنیم و با رأی، بهترینش را بالا می‌بریم.</p>
        <ol className="hm-steps">
          <li><span>۱</span>واژه‌ای را پیدا کن که دوست داری فارسی‌اش کنی.</li>
          <li><span>۲</span>یک معادل فارسی پیشنهاد بده، با یک جمله‌ی نمونه.</li>
          <li><span>۳</span>به معادل‌ها رأی بده؛ هر که بیشتر رأی بیاورد بالا می‌آید.</li>
        </ol>
        {/* Results update as you type; Enter just jumps to them. */}
        <form className="hm-search" role="search" onSubmit={(e) => { e.preventDefault(); e.currentTarget.querySelector('input').blur(); document.getElementById('feed')?.scrollIntoView({ behavior: 'smooth' }) }}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M10.5 4a6.5 6.5 0 015.2 10.4l4 4-1.4 1.4-4-4A6.5 6.5 0 1110.5 4zm0 2a4.5 4.5 0 100 9 4.5 4.5 0 000-9z" fill="currentColor" /></svg>
          <input type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی واژه یا معادل" aria-label="جست‌وجو" />
        </form>
      </section>

      <section id="feed" className="hm-feed">
        <div className="hm-bar">
          <div className="tabs" role="tablist" aria-label="مرتب‌سازی">
            {sorts.map((t) => (
              <button key={t.key} role="tab" aria-selected={sort === t.key} className={sort === t.key ? 'on' : ''} onClick={() => setSort(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="hm-tools">
            <div className="hm-kinds" role="group" aria-label="نوع">
              {kinds.map((k) => (
                <button key={k.key} className={kind === k.key ? 'on' : ''} onClick={() => setKind(k.key)}>{k.label}</button>
              ))}
            </div>
            <div className="hm-kinds hm-filters" role="group" aria-label="وضعیت">
              {filters.map((f) => (
                <button key={f.key} className={filter === f.key ? 'on' : ''} aria-pressed={filter === f.key} onClick={() => setFilter(filter === f.key ? '' : f.key)}>
                  {f.label}{counts && <span className="hm-count">{faNum(counts[f.key === 'empty' ? 'empty' : 'noNeed'])}</span>}
                </button>
              ))}
            </div>
            <div className="hm-view" role="group" aria-label="نما">
              <button className={view === 'cards' ? 'on' : ''} onClick={() => setView('cards')} aria-label="نمای کارتی" title="نمای کارتی">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="currentColor" d="M3 3h8v10H3zm10 0h8v6h-8zM3 15h8v6H3zm10-4h8v10h-8z" /></svg>
              </button>
              <button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')} aria-label="نمای جدولی" title="نمای جدولی">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="currentColor" d="M3 4h18v3H3zm0 6.5h18v3H3zM3 17h18v3H3z" /></svg>
              </button>
            </div>
          </div>
        </div>

        {cats.some((c) => c.count) && (
          <nav className="hm-cats scroll-x" aria-label="دسته‌ها">
            <button className={cat === '' ? 'on' : ''} aria-pressed={cat === ''} onClick={() => setCat('')}>همه‌ی دسته‌ها</button>
            {cats.filter((c) => c.count || c.slug === cat).map((c) => (
              <button key={c.id} className={cat === c.slug ? 'on' : ''} aria-pressed={cat === c.slug} onClick={() => setCat(cat === c.slug ? '' : c.slug)}>
                {c.name}<span className="hm-count">{faNum(c.count || 0)}</span>
              </button>
            ))}
          </nav>
        )}

        {words === null ? (
          <div className="hm-loading">…</div>
        ) : words.length === 0 ? (
          <div className="empty">
            {q ? (
              <>
                <p>«{q}» هنوز مطرح نشده. <Link to="/new">طرحش کن</Link>.</p>
                {near.length > 0 && (
                  <div className="near-words">
                    <p className="muted small">شاید منظورت این‌ها بود:</p>
                    <ul>
                      {near.map((w) => <li key={w.id}><Link to={`/w/${w.id}`}>{w.term}</Link>{w.top && <span className="muted small"> · {w.top}</span>}</li>)}
                    </ul>
                  </div>
                )}
              </>
            ) : filter === 'empty' ? 'همه‌ی واژه‌ها دست‌کم یک پیشنهاد دارند.' : filter === 'noneed' ? 'هنوز واژه‌ای این‌طور علامت نخورده.' : cat ? 'در این دسته هنوز واژه‌ای نیست.' : 'هنوز واژه‌ای نیست.'}
          </div>
        ) : view === 'cards' ? (
          <div className="tiles">
            {words.map((w) => <WordTile key={w.id} word={w} {...(layout[w.id] || {})} />)}
          </div>
        ) : (
          <>
            <div className="wrow wrow-head" aria-hidden>
              <span className="wrow-term">واژه</span>
              <span className="wrow-alt">پیشنهاد پیشتاز</span>
              <span className="wrow-meta" />
              <span className="wrow-kind" />
            </div>
            <div className="wrows">
              {words.map((w) => <WordRow key={w.id} word={w} />)}
            </div>
          </>
        )}
        {words && more && (
          <div className="center" ref={sentinel}>
            <button className="btn btn-ghost" onClick={loadMore}>بیشتر</button>
          </div>
        )}
      </section>

      <section className="home-subscribe">
        <SubscribeBox />
      </section>
    </>
  )
}
