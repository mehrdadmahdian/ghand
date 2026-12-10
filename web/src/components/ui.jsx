import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from './dialog'
import { api, faNum, KINDS } from '../api'
import { useAuth } from '../auth'
import { setPendingVote } from '../pending'

export function Logo({ mark = true }) {
  // The tile mark from the chosen design, then the name set in the site's type.
  return (
    <span className="logo">
      {mark && <img className="logo-mark-img" src="/img/logo-mark.png" alt="" width="44" height="44" />}
      <span className="logo-word">سخنچه</span>
    </span>
  )
}

const hues = [18, 38, 160, 200, 260, 330]
export function Avatar({ user, size = 40 }) {
  if (!user) return null
  if (user.avatarUrl) {
    return <img className="avatar" src={user.avatarUrl} alt="" width={size} height={size} referrerPolicy="no-referrer" />
  }
  const name = user.displayName || user.username || '?'
  let h = 0
  for (const c of user.username || name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const hue = hues[h % hues.length]
  return (
    <span
      className="avatar avatar-letter"
      style={{ width: size, height: size, fontSize: size * 0.42, '--h': hue }}
      aria-hidden
    >
      {[...name][0]}
    </span>
  )
}

export function AuthorChip({ author, official }) {
  if (official) return <span className="chip chip-official">پیشنهاد اولیه</span>
  if (!author) return <span className="chip">ناشناس</span>
  return (
    <Link to={`/u/${author.username}`} className="chip chip-author">
      <Avatar user={author} size={20} />
      {author.displayName}
    </Link>
  )
}

export function KindBadge({ kind }) {
  const k = KINDS[kind] || KINDS.find
  return <span className={`chip kind kind-${kind}`} title={k.hint}>{k.label}</span>
}

export function WordCard({ word }) {
  return (
    <Link to={`/w/${word.id}`} className="card word-card">
      <div className="word-card-kind">
        <KindBadge kind={word.kind} />
        {word.hidden && <span className="chip chip-hidden">پنهان</span>}
      </div>
      <div className="word-card-top">
        <span className="term">{word.term}</span>
        {word.termEn && <span className="term-en" dir="ltr">{word.termEn}</span>}
        <span className="arrow" aria-hidden>←</span>
        {word.top ? (
          <span className="alt">{word.top.text}</span>
        ) : (
          <span className="alt alt-empty">؟</span>
        )}
      </div>
      {word.context && <p className="word-context">{word.context}</p>}
      <div className="word-meta">
        <span>{faNum(word.suggestionCount)} پیشنهاد</span>
        <span className="dot" />
        <span>{faNum(word.voteCount)} رأی</span>
        {word.author && (
          <>
            <span className="dot" />
            <span className="ellipsis">از {word.author.displayName}</span>
          </>
        )}
      </div>
    </Link>
  )
}

// A tile in the home grid. size: 'xl' | 'wide' | 'n'.
const META = {
  sugg: 'M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8l-4 4V5a1 1 0 0 1 1-1z',
  vote: 'M12 4 4 14h5v6h6v-6h5z',
  hot: 'M13 2s1 3-1 6-4 4-4 8a5 5 0 0 0 10 0c0-3-2-5-2-5s0 3-2 3c0-5 3-7-1-12z',
}
export const MetaIcon = ({ d }) => <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden className="meta-ico"><path fill="currentColor" d={d} /></svg>

// Long words get a smaller size class so they stay on one line.
export function termSize(term = '') {
  const n = [...term].length
  return n > 18 ? 'very-long' : n > 12 ? 'long' : ''
}

export function WordTile({ word, size = 'n', hot, fresh }) {
  const tops = word.tops?.length ? word.tops : word.top ? [word.top] : []
  const positive = tops.reduce((n, t) => n + Math.max(0, t.score), 0)
  const pct = (t) => (positive ? Math.round((Math.max(0, t.score) / positive) * 100) : 0)
  const lead = tops[0]
  // A word with several senses shows each sense's leader instead of a ranking.
  const senses = word.senseTops?.length > 1 ? word.senseTops.slice(0, 3) : null
  const rest = senses ? [] : size === 'xl' ? tops.slice(1, 3) : size === 'wide' ? tops.slice(1, 2) : []
  return (
    <Link to={`/w/${word.id}`} className={`tile tile-${size}`}>
      <div className="tile-top">
        <span className="tile-names">
          <span className={`tile-term ${termSize(word.term)}`}>{word.term}</span>
          {word.termEn && <span className="tile-en" dir="ltr">{word.termEn}</span>}
        </span>
        <span className="tile-badges">
          {hot && <span className="tile-badge hot">داغ</span>}
          {fresh && <span className="tile-badge">تازه</span>}
          {word.kind === 'coin' && <span className="tile-badge">واژه‌سازی</span>}
          {word.hidden && <span className="tile-badge">پنهان</span>}
        </span>
      </div>
      <div className={`tile-main ${senses ? 'tile-senses' : ''}`}>
        {senses ? senses.map((x) => (
          <span key={x.id} className="tile-alt"><i aria-hidden>←</i>{x.noNeed ? 'جایگزین نمی‌خواهد' : x.text || '؟'}{x.label && <small>{x.label}</small>}</span>
        )) : word.noNeed ? (
          <span className="tile-noneed">نیازی به جایگزین نیست</span>
        ) : lead ? (
          <>
            <span className="tile-alt"><i aria-hidden>←</i>{lead.text}</span>
            {positive > 0 && size !== 'n' && <span className="tile-pct">٪{faNum(pct(lead))}</span>}
          </>
        ) : (
          <span className="tile-none">منتظر اولین پیشنهاد</span>
        )}
      </div>
      {rest.length > 0 && !word.noNeed && (
        <ul className="tile-rest">
          {rest.map((t) => (
            <li key={t.text}>
              <span>{t.text}</span>
              <i style={{ '--w': `${pct(t)}%` }} />
              {positive > 0 && <b>٪{faNum(pct(t))}</b>}
            </li>
          ))}
        </ul>
      )}
      <div className="tile-meta">
        <span title="پیشنهاد"><MetaIcon d={META.sugg} />{faNum(word.suggestionCount)}</span>
        <span title="رأی"><MetaIcon d={META.vote} />{faNum(word.voteCount)}</span>
        {word.recentVotes > 0 && size !== 'n' && <span title="رأی این هفته"><MetaIcon d={META.hot} />{faNum(word.recentVotes)}</span>}
      </div>
    </Link>
  )
}

// One line in the home list: loanword, leading alternative, counts.
export function WordRow({ word }) {
  return (
    <Link to={`/w/${word.id}`} className="wrow">
      <span className="wrow-term">{word.term}</span>
      <span className="wrow-alt">{word.senseTops?.length > 1 ? word.senseTops.map((x) => (x.noNeed ? 'جایگزین نمی‌خواهد' : x.text || '؟')).join(' / ') : word.noNeed ? <span className="wrow-noneed">نیازی به جایگزین نیست</span> : word.top ? word.top.text : <span className="wrow-none">هنوز پیشنهادی نیست</span>}</span>
      <span className="wrow-meta">
        <span>{faNum(word.suggestionCount)} پیشنهاد</span>
        <span>{faNum(word.voteCount)} رأی</span>
      </span>
      <span className={`wrow-kind kind-${word.kind}`}>{word.kind === 'coin' ? KINDS.coin.label : ''}</span>
      {word.hidden && <span className="chip chip-hidden">پنهان</span>}
    </Link>
  )
}

// Up/down vote with optimistic update.
function useVote(suggestion, onChange) {
  const { user } = useAuth()
  const nav = useNavigate()
  const { pathname, search } = useLocation()
  const [busy, setBusy] = useState(false)
  return async function cast(v) {
    if (!user) {
      setPendingVote(suggestion.id, v, pathname)
      return nav(`/login?next=${encodeURIComponent(pathname + search)}`)
    }
    if (busy) return
    const next = suggestion.myVote === v ? 0 : v
    const prev = suggestion
    const up = prev.up + (next === 1) - (prev.myVote === 1)
    const down = prev.down + (next === -1) - (prev.myVote === -1)
    onChange({ ...prev, myVote: next, up, down, score: up - down })
    setBusy(true)
    try {
      await api.vote(prev.id, next)
    } catch (e) {
      onChange(prev)
      if (e.status === 403) window.alert(e.message)
    } finally {
      setBusy(false)
    }
  }
}

const UpIcon = () => <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden><path d="M12 5l7 8h-4.5v6h-5v-6H5z" fill="currentColor" /></svg>
const DownIcon = () => <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden><path d="M12 19l-7-8h4.5V5h5v6H19z" fill="currentColor" /></svg>

export function Vote({ suggestion, onChange }) {
  const cast = useVote(suggestion, onChange)
  return (
    <div className="vote" role="group" aria-label="رأی">
      <button className={`vote-btn up ${suggestion.myVote === 1 ? 'on' : ''}`} onClick={() => cast(1)} aria-label="موافقم"><UpIcon /></button>
      <span className={`vote-score ${suggestion.score > 0 ? 'pos' : suggestion.score < 0 ? 'neg' : ''}`}>{faNum(suggestion.score)}</span>
      <button className={`vote-btn down ${suggestion.myVote === -1 ? 'on' : ''}`} onClick={() => cast(-1)} aria-label="مخالفم"><DownIcon /></button>
    </div>
  )
}

// One quiet vote toggle with its count, for the word page.
export function VoteButton({ suggestion, onChange }) {
  const cast = useVote(suggestion, onChange)
  const on = suggestion.myVote === 1
  return (
    <button className={`vbtn ${on ? 'on' : ''}`} onClick={() => cast(1)} aria-pressed={on} aria-label={on ? 'پس گرفتن رأی' : 'رأی به این پیشنهاد'}>
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden><path d="M12 5l7 8h-4.5v6h-5v-6H5z" fill="currentColor" /></svg>
      <b>{faNum(suggestion.up)}</b>
    </button>
  )
}

// One up-vote on a comment or a poem/quote. vote(on) returns {up, myVote}.
export function UpButton({ item, vote, onChange, label = 'امتیاز' }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const on = !!item.myVote
  async function click() {
    if (!user) return navigate('/login')
    setBusy(true)
    try {
      const r = await vote(!on)
      onChange({ ...item, ...r })
    } finally {
      setBusy(false)
    }
  }
  return (
    <button className={`vbtn vbtn-sm ${on ? 'on' : ''}`} disabled={busy} onClick={click} aria-pressed={on} aria-label={on ? 'پس گرفتن امتیاز' : label}>
      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden><path d="M12 5l7 8h-4.5v6h-5v-6H5z" fill="currentColor" /></svg>
      <b>{faNum(item.up || 0)}</b>
    </button>
  )
}

// Two labelled buttons with their own counts, for the word page.
export function VotePair({ suggestion, onChange }) {
  const cast = useVote(suggestion, onChange)
  return (
    <div className="vpair" role="group" aria-label="رأی">
      <button className={`vpair-btn up ${suggestion.myVote === 1 ? 'on' : ''}`} onClick={() => cast(1)} aria-pressed={suggestion.myVote === 1}>
        <UpIcon /><span>موافق</span><b>{faNum(suggestion.up)}</b>
      </button>
      <button className={`vpair-btn down ${suggestion.myVote === -1 ? 'on' : ''}`} onClick={() => cast(-1)} aria-pressed={suggestion.myVote === -1}>
        <DownIcon /><span>مخالف</span><b>{faNum(suggestion.down)}</b>
      </button>
    </div>
  )
}

export function Skeleton({ rows = 3 }) {
  return (
    <div className="grid">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="card skeleton" />
      ))}
    </div>
  )
}

// "Tell me about new words" box — works for guests (email) and members (one tap).
export function SubscribeBox({ compact }) {
  const { user } = useAuth()
  const [status, setStatus] = useState(null) // none | pending | active
  const [email, setEmail] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (user) api.subscribeStatus().then((d) => setStatus(d.status)).catch(() => setStatus('none'))
    else setStatus('none')
  }, [user?.id])

  async function sub(e) {
    e?.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const d = await api.subscribe(email)
      setStatus(d.status)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function unsub() {
    setBusy(true)
    try { await api.unsubscribe(); setStatus('none') } finally { setBusy(false) }
  }

  if (status === null) return null
  return (
    <div className={`card subscribe ${compact ? 'compact' : ''}`}>
      <div className="subscribe-text">
        <strong>{status === 'active' ? 'عضو خبرنامه هستی' : 'خبرنامه‌ی واژه‌های تازه'}</strong>
        <p className="muted">
          {status === 'active'
            ? 'وقتی واژه‌ی تازه‌ای به رأی نیاز داشته باشد، حداکثر روزی یک ایمیل می‌فرستیم.'
            : status === 'pending'
              ? 'ایمیل تأیید فرستاده شد. برای شروع، پیوند داخل آن را باز کن.'
              : 'حداکثر روزی یک ایمیل، فقط وقتی واژه‌ی تازه‌ای به رأی نیاز دارد. لغوش یک کلیک است.'}
        </p>
      </div>
      {status === 'active' ? (
        <button className="btn btn-ghost btn-sm" onClick={unsub} disabled={busy}>لغو خبرنامه</button>
      ) : status === 'pending' ? null : user ? (
        <button className="btn btn-primary btn-sm" onClick={sub} disabled={busy}>عضو می‌شوم</button>
      ) : (
        <form className="subscribe-form" onSubmit={sub}>
          <input className="input" type="email" dir="ltr" placeholder="ایمیل" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <button className="btn btn-primary btn-sm" disabled={busy}>عضویت</button>
        </form>
      )}
      {err && <p className="form-error">{err}</p>}
    </div>
  )
}

// Simple modal shell used by the report dialog.
export function Modal({ title, onClose, children }) {
  const ref = useRef(null)
  useDialog(ref, onClose)
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={ref} tabIndex={-1} className="sheet sheet-sm" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="بستن">✕</button>
        </div>
        <div className="sheet-pad">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
