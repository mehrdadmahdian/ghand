import { Link, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, faNum, KINDS } from '../api'
import { useAuth } from '../auth'

export function Logo({ size = 30 }) {
  // A sugar cube, seen in isometric.
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="logo">
      <path d="M20 4 35 12.5 20 21 5 12.5Z" fill="var(--sugar-top)" />
      <path d="M5 12.5 20 21v15L5 27.5Z" fill="var(--sugar-left)" />
      <path d="M35 12.5 20 21v15l15-8.5Z" fill="var(--sugar-right)" />
      <circle cx="13" cy="21" r="1.3" fill="#fff" opacity=".7" />
      <circle cx="26" cy="26" r="1.1" fill="#fff" opacity=".6" />
      <circle cx="21" cy="12" r="1.2" fill="#fff" opacity=".8" />
    </svg>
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
  if (official) return <span className="chip chip-official">✦ پیشنهاد قند پارسی</span>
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
  return <span className={`chip kind kind-${kind}`} title={k.hint}>{kind === 'coin' ? '✦' : '⌕'} {k.label}</span>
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

// Up/down vote control with optimistic update.
export function Vote({ suggestion, onChange }) {
  const { user } = useAuth()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)

  async function cast(v) {
    if (!user) return nav('/login')
    if (busy) return
    const next = suggestion.myVote === v ? 0 : v
    const prev = suggestion
    const up = prev.up + (next === 1) - (prev.myVote === 1)
    const down = prev.down + (next === -1) - (prev.myVote === -1)
    onChange({ ...prev, myVote: next, up, down, score: up - down })
    setBusy(true)
    try {
      await api.vote(prev.id, next)
    } catch {
      onChange(prev)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="vote" role="group" aria-label="رأی">
      <button className={`vote-btn up ${suggestion.myVote === 1 ? 'on' : ''}`} onClick={() => cast(1)} aria-label="موافقم">
        <svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 5l7 8h-4.5v6h-5v-6H5z" fill="currentColor" /></svg>
      </button>
      <span className={`vote-score ${suggestion.score > 0 ? 'pos' : suggestion.score < 0 ? 'neg' : ''}`}>{faNum(suggestion.score)}</span>
      <button className={`vote-btn down ${suggestion.myVote === -1 ? 'on' : ''}`} onClick={() => cast(-1)} aria-label="مخالفم">
        <svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 19l-7-8h4.5V5h5v6H19z" fill="currentColor" /></svg>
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
        <strong>{status === 'active' ? 'خبرت می‌کنیم 🙌' : 'واژه‌ی تازه که اومد، خبرت کنیم؟'}</strong>
        <p className="muted">
          {status === 'active'
            ? 'هر وقت واژه‌ی تازه‌ای منتظر رأی بود، روزی حداکثر یک ایمیل برات می‌فرستیم.'
            : status === 'pending'
              ? 'یه ایمیل تأیید برات فرستادیم؛ پیوندش رو باز کن تا شروع کنیم.'
              : 'روزی حداکثر یک ایمیل، فقط وقتی واژه‌ای منتظر رأی توست. هر وقت خواستی با یک کلیک لغوش کن.'}
        </p>
      </div>
      {status === 'active' ? (
        <button className="btn btn-ghost btn-sm" onClick={unsub} disabled={busy}>دیگه نفرست</button>
      ) : status === 'pending' ? null : user ? (
        <button className="btn btn-primary btn-sm" onClick={sub} disabled={busy}>آره، خبرم کن</button>
      ) : (
        <form className="subscribe-form" onSubmit={sub}>
          <input className="input" type="email" dir="ltr" placeholder="ایمیل" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <button className="btn btn-primary btn-sm" disabled={busy}>خبرم کن</button>
        </form>
      )}
      {err && <p className="form-error">{err}</p>}
    </div>
  )
}

// Simple modal shell used by the report dialog.
export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet sheet-sm" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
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
