import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, faNum } from '../api'
import { Skeleton, SubscribeBox, WordCard } from '../components/ui'

const sorts = [
  { key: 'top', label: 'پررأی‌ترین' },
  { key: 'new', label: 'تازه‌ترین' },
  { key: 'open', label: 'منتظر رأی' },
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
      <section className="photo-hero bleed">
        <img className="photo-hero-img" src="/img/hafez.jpg" alt="" fetchPriority="high" />
        <div className="photo-hero-veil" />
        <div className="photo-hero-inner">
          <p className="eyebrow on-photo">واژه‌یابی گروهی</p>
          <h1>
            می‌گن <s>معادل</s> نداریم؟
            <br />
            <span className="grad-light">با هم پیداش می‌کنیم.</span>
          </h1>
          <p className="lead">
            اینجا کلاس ادبیات نیست. یه واژه‌ی فرنگی که هر روز می‌بینی رو بذار وسط،
            بقیه پیشنهاد می‌دن، رأی می‌دیم و بهترینش می‌مونه.
          </p>
          <div className="hero-actions">
            <Link to="/new" className="btn btn-light">یه واژه بذار وسط</Link>
            <a href="#feed" className="btn btn-glass">ببین چی داریم</a>
          </div>
          {stats && (
            <dl className="stats on-photo">
              <div><dt>واژه</dt><dd>{faNum(stats.words)}</dd></div>
              <div><dt>پیشنهاد</dt><dd>{faNum(stats.suggestions)}</dd></div>
              <div><dt>رأی</dt><dd>{faNum(stats.votes)}</dd></div>
              <div><dt>هم‌واژه</dt><dd>{faNum(stats.people)}</dd></div>
            </dl>
          )}
        </div>
        <span className="photo-credit">آرامگاه حافظ، شیراز</span>
      </section>

      <section className="how">
        <div className="how-step">
          <span className="how-num">۱</span>
          <h3>یه واژه بذار وسط</h3>
          <p>«فیدبک»، «ددلاین»، «اسپویل»… هر واژه‌ای که فکر می‌کنی فارسی‌اش جا نیفتاده.</p>
        </div>
        <div className="how-step">
          <span className="how-num">۲</span>
          <h3>پیشنهاد بده</h3>
          <p>اگه معادلش هست، بگو چیه. اگه نیست، یه واژه‌ی تازه بساز. ساده و خودمونی.</p>
        </div>
        <div className="how-step">
          <span className="how-num">۳</span>
          <h3>رأی بده و پخشش کن</h3>
          <p>بهترین پیشنهاد بالا می‌آد. کارتش رو بفرست توی اینستا و توییتر تا جا بیفته.</p>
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
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دنبال چه واژه‌ای هستی؟" aria-label="جست‌وجو" />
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
            {q ? <>«{q}» هنوز اینجا نیست. <Link to="/new">تو بذارش وسط</Link>.</> : 'هنوز چیزی اینجا نیست.'}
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
