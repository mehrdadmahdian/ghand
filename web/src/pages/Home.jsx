import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, faNum } from '../api'
import { Skeleton, SubscribeBox, WordCard } from '../components/ui'

const sorts = [
  { key: 'top', label: 'پررأی‌ترین' },
  { key: 'new', label: 'تازه‌ترین' },
  { key: 'open', label: 'نیازمند رأی' },
]
const kinds = [
  { key: '', label: 'همه' },
  { key: 'find', label: 'معادل‌یابی' },
  { key: 'coin', label: 'واژه‌سازی' },
]

export default function Home() {
  const [sort, setSort] = useState('top')
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const [words, setWords] = useState(null)
  const [stats, setStats] = useState(null)
  const [more, setMore] = useState(false)
  const timer = useRef()

  useEffect(() => {
    api.stats().then(setStats).catch(() => {})
  }, [])

  useEffect(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      api.words({ sort, q, kind }).then((d) => {
        setWords(d.words)
        setMore(d.words.length === 20)
      }).catch(() => setWords([]))
    }, q ? 250 : 0)
    return () => clearTimeout(timer.current)
  }, [sort, q, kind])

  async function loadMore() {
    const d = await api.words({ sort, q, kind, offset: words.length })
    setWords((w) => [...w, ...d.words])
    setMore(d.words.length === 20)
  }

  return (
    <>
      <section className="intro">
        <h1>معادل فارسی واژه‌های فرنگی،<br />با پیشنهاد و رأی همه.</h1>
        <p className="lead">
          واژه‌ای را که هر روز به کار می‌بری ولی فارسی‌اش جا نیفتاده مطرح کن.
          دیگران پیشنهاد می‌دهند، رأی می‌دهند و بهترین پیشنهاد بالا می‌آید.
        </p>
        <div className="intro-actions">
          <Link to="/new" className="btn btn-primary">طرح یک واژه</Link>
          <a href="#feed" className="btn btn-ghost">دیدن واژه‌ها</a>
        </div>
        {stats && (
          <dl className="stats">
            <div><dt>واژه</dt><dd>{faNum(stats.words)}</dd></div>
            <div><dt>پیشنهاد</dt><dd>{faNum(stats.suggestions)}</dd></div>
            <div><dt>رأی</dt><dd>{faNum(stats.votes)}</dd></div>
            <div><dt>عضو</dt><dd>{faNum(stats.people)}</dd></div>
          </dl>
        )}
      </section>

      <section className="how">
        <div className="how-step">
          <span className="how-num">۱</span>
          <h3>طرح واژه</h3>
          <p>واژه‌ی فرنگی‌ای را که فکر می‌کنی معادل خوبی ندارد، با یک جمله‌ی نمونه مطرح کن.</p>
        </div>
        <div className="how-step">
          <span className="how-num">۲</span>
          <h3>پیشنهاد</h3>
          <p>اگر معادلی هست، آن را بنویس. اگر نیست، واژه‌ای تازه پیشنهاد کن.</p>
        </div>
        <div className="how-step">
          <span className="how-num">۳</span>
          <h3>رأی</h3>
          <p>پیشنهادها با رأی مرتب می‌شوند. کارت هر واژه را می‌توانی هم‌رسانی کنی.</p>
        </div>
      </section>

      <section id="feed" className="feed">
        <div className="feed-bar">
          <div className="tabs" role="tablist" aria-label="مرتب‌سازی">
            {sorts.map((t) => (
              <button key={t.key} role="tab" aria-selected={sort === t.key} className={sort === t.key ? 'on' : ''} onClick={() => setSort(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
          <label className="search">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M10.5 4a6.5 6.5 0 015.2 10.4l4 4-1.4 1.4-4-4A6.5 6.5 0 1110.5 4zm0 2a4.5 4.5 0 100 9 4.5 4.5 0 000-9z" fill="currentColor" /></svg>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی واژه" aria-label="جست‌وجو" />
          </label>
        </div>
        <div className="chips-row" role="group" aria-label="نوع">
          {kinds.map((k) => (
            <button key={k.key} className={`chip-btn ${kind === k.key ? 'on' : ''}`} onClick={() => setKind(k.key)}>{k.label}</button>
          ))}
        </div>

        {words === null ? (
          <Skeleton rows={6} />
        ) : words.length === 0 ? (
          <div className="empty">
            {q ? <>«{q}» هنوز مطرح نشده. <Link to="/new">طرحش کن</Link>.</> : 'هنوز واژه‌ای نیست.'}
          </div>
        ) : (
          <>
            <div className="grid">
              {words.map((w, i) => (
                <div key={w.id} className="rise" style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }}>
                  <WordCard word={w} />
                </div>
              ))}
            </div>
            {more && (
              <div className="center">
                <button className="btn btn-ghost" onClick={loadMore}>بیشتر</button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="home-subscribe">
        <SubscribeBox />
      </section>
    </>
  )
}
