import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, faNum } from '../api'
import { Skeleton, WordCard } from '../components/ui'

const tabs = [
  { key: 'top', label: 'پررأی‌ترین' },
  { key: 'new', label: 'تازه‌ترین' },
  { key: 'open', label: 'چشم‌به‌راه رأی' },
]

export default function Home() {
  const [sort, setSort] = useState('top')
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
      api.words({ sort, q }).then((d) => {
        setWords(d.words)
        setMore(d.words.length === 20)
      }).catch(() => setWords([]))
    }, q ? 250 : 0)
    return () => clearTimeout(timer.current)
  }, [sort, q])

  async function loadMore() {
    const d = await api.words({ sort, q, offset: words.length })
    setWords((w) => [...w, ...d.words])
    setMore(d.words.length === 20)
  }

  return (
    <>
      <section className="hero">
        <p className="eyebrow">واژه‌سازی مردمی</p>
        <h1>
          می‌گویند <s>معادل</s> نداریم؟
          <br />
          <span className="grad">با هم می‌سازیمش.</span>
        </h1>
        <p className="lead">
          واژه‌ای بیگانه که هر روز در شبکه‌های اجتماعی می‌بینی را به رأی بگذار، جایگزین پیشنهاد کن، و به بهترین‌ها رأی بده.
          فارسیِ روان، چه ریشه‌ی پارسی داشته باشد چه عربیِ جاافتاده.
        </p>
        <div className="hero-actions">
          <Link to="/new" className="btn btn-primary">یک واژه به رأی بگذار</Link>
          <a href="#feed" className="btn btn-ghost">دیدن واژه‌ها</a>
        </div>
        {stats && (
          <dl className="stats">
            <div><dt>واژه</dt><dd>{faNum(stats.words)}</dd></div>
            <div><dt>پیشنهاد</dt><dd>{faNum(stats.suggestions)}</dd></div>
            <div><dt>رأی</dt><dd>{faNum(stats.votes)}</dd></div>
            <div><dt>هم‌واژه</dt><dd>{faNum(stats.people)}</dd></div>
          </dl>
        )}
      </section>

      <section id="feed" className="feed">
        <div className="feed-bar">
          <div className="tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.key} role="tab" aria-selected={sort === t.key} className={sort === t.key ? 'on' : ''} onClick={() => setSort(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
          <label className="search">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M10.5 4a6.5 6.5 0 015.2 10.4l4 4-1.4 1.4-4-4A6.5 6.5 0 1110.5 4zm0 2a4.5 4.5 0 100 9 4.5 4.5 0 000-9z" fill="currentColor" /></svg>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی واژه یا پیشنهاد…" />
          </label>
        </div>

        {words === null ? (
          <Skeleton rows={6} />
        ) : words.length === 0 ? (
          <div className="empty">
            {q ? <>«{q}» هنوز به رأی گذاشته نشده. <Link to="/new">تو اولین نفر باش</Link>.</> : 'هنوز واژه‌ای نیست.'}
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
    </>
  )
}
