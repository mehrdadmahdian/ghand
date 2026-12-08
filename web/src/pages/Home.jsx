import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, faNum } from '../api'
import { SubscribeBox, WordRow } from '../components/ui'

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
      <section className="hm-head">
        <h1>معادل فارسی واژه‌های فرنگی</h1>
        <p className="hm-lead">واژه‌ای را طرح کن، معادل پیشنهاد بده و به بهترین پیشنهاد رأی بده.</p>
        <div className="hm-search-row">
          <label className="hm-search">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M10.5 4a6.5 6.5 0 015.2 10.4l4 4-1.4 1.4-4-4A6.5 6.5 0 1110.5 4zm0 2a4.5 4.5 0 100 9 4.5 4.5 0 000-9z" fill="currentColor" /></svg>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی واژه، مثلاً «فیدبک»" aria-label="جست‌وجو" />
          </label>
          <Link to="/new" className="btn btn-primary hm-new">طرح واژه</Link>
        </div>
        {stats && (
          <p className="hm-stats">
            {faNum(stats.words)} واژه · {faNum(stats.suggestions)} پیشنهاد · {faNum(stats.votes)} رأی · {faNum(stats.people)} عضو
          </p>
        )}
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
          <div className="hm-kinds" role="group" aria-label="نوع">
            {kinds.map((k) => (
              <button key={k.key} className={kind === k.key ? 'on' : ''} onClick={() => setKind(k.key)}>{k.label}</button>
            ))}
          </div>
        </div>

        <div className="wrow wrow-head" aria-hidden>
          <span className="wrow-term">واژه</span>
          <span className="wrow-alt">پیشنهاد پیشتاز</span>
          <span className="wrow-meta" />
          <span className="wrow-kind" />
        </div>

        {words === null ? (
          <div className="hm-loading">…</div>
        ) : words.length === 0 ? (
          <div className="empty">
            {q ? <>«{q}» هنوز مطرح نشده. <Link to="/new">طرحش کن</Link>.</> : 'هنوز واژه‌ای نیست.'}
          </div>
        ) : (
          <>
            <div className="wrows">
              {words.map((w) => <WordRow key={w.id} word={w} />)}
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
