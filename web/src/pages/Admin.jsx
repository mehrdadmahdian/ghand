import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, faNum, REPORT_REASONS, timeAgo } from '../api'
import { useAuth } from '../auth'
import { Avatar, KindBadge } from '../components/ui'

const TABS = [
  { key: 'overview', label: 'نمای کلی' },
  { key: 'reports', label: 'گزارش‌ها' },
  { key: 'users', label: 'کاربرها' },
  { key: 'words', label: 'رأی‌گیری‌ها' },
  { key: 'messages', label: 'پیام‌ها' },
]

function useLoad(fn, deps) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const reload = () => fn().then(setData).catch((e) => setErr(e.message))
  useEffect(() => { setData(null); reload() }, deps)
  return [data, reload, err]
}

function Overview({ go }) {
  const [o] = useLoad(api.admin.overview, [])
  if (!o) return <div className="card skeleton" />
  const tiles = [
    ['گزارش باز', o.openReports, 'reports', o.openReports > 0],
    ['پیام نخوانده', o.unreadMessages, 'messages', o.unreadMessages > 0],
    ['کاربر', o.people, 'users'],
    ['کاربر تازه (۷ روز)', o.newUsersWeek, 'users'],
    ['رأی‌گیری', o.words, 'words'],
    ['رأی‌گیری تازه (۷ روز)', o.newWordsWeek, 'words'],
    ['پیشنهاد', o.suggestions],
    ['رأی', o.votes],
    ['مسدود', o.blocked, 'users'],
    ['پنهان', o.hidden, 'words'],
    ['عضو خبرنامه', o.subscribers],
  ]
  return (
    <div className="admin-tiles">
      {tiles.map(([label, n, tab, hot]) => (
        <button key={label} className={`card admin-tile ${hot ? 'hot' : ''}`} onClick={() => tab && go(tab)} disabled={!tab}>
          <span className="admin-tile-n">{faNum(n)}</span>
          <span className="muted">{label}</span>
        </button>
      ))}
    </div>
  )
}

function Reports() {
  const [status, setStatus] = useState('open')
  const [data, reload, err] = useLoad(() => api.admin.reports(status), [status])
  async function act(id, action) {
    await api.admin.resolve(id, action)
    reload()
  }
  return (
    <>
      <div className="chips-row">
        {[['open', 'باز'], ['resolved', 'رسیدگی‌شده'], ['dismissed', 'ردشده']].map(([k, l]) => (
          <button key={k} className={`chip-btn ${status === k ? 'on' : ''}`} onClick={() => setStatus(k)}>{l}</button>
        ))}
      </div>
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : data.reports.length === 0 ? <div className="empty">گزارشی نیست. 🎉</div> : (
        <div className="admin-list">
          {data.reports.map((r) => (
            <div key={r.id} className="card admin-row">
              <div className="admin-row-main">
                <div className="admin-row-title">
                  <Link to={`/w/${r.wordId}`} target="_blank" className="strong-link">{r.wordTerm}</Link>
                  {r.wordHidden && <span className="chip chip-hidden">پنهان</span>}
                  <span className="chip chip-warn">{REPORT_REASONS[r.reason]}</span>
                  {r.openForWord > 1 && <span className="chip">{faNum(r.openForWord)} گزارش باز</span>}
                </div>
                {r.note && <p className="admin-note">«{r.note}»</p>}
                <p className="muted small">
                  از {r.reporter ? <Link to={`/u/${r.reporter.username}`}>{r.reporter.displayName}</Link> : 'کاربر پاک‌شده'} · {timeAgo(r.createdAt)}
                </p>
              </div>
              {r.status === 'open' && (
                <div className="admin-row-actions">
                  <button className="btn btn-sm btn-danger" onClick={() => act(r.id, 'hide')}>پنهانش کن</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => act(r.id, 'dismiss')}>مشکلی نداره</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Users() {
  const { user: me } = useAuth()
  const [q, setQ] = useState('')
  const [data, reload, err] = useLoad(() => api.admin.users(q), [q])
  async function block(u) {
    const blocking = !u.blockedAt
    if (blocking && !window.confirm(`«${u.displayName}» مسدود شود؟ از همه‌جا بیرون می‌افتد و دیگر نمی‌تواند وارد شود.`)) return
    await api.admin.block(u.id, blocking)
    reload()
  }
  return (
    <>
      <label className="search wide">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="نام، شناسه یا ایمیل…" />
      </label>
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : (
        <div className="admin-list">
          {data.users.map((u) => (
            <div key={u.id} className={`card admin-row ${u.blockedAt ? 'blocked' : ''}`}>
              <Avatar user={u} size={40} />
              <div className="admin-row-main">
                <div className="admin-row-title">
                  <Link to={`/u/${u.username}`} className="strong-link">{u.displayName}</Link>
                  {u.role === 'admin' && <span className="chip chip-official">مدیر</span>}
                  {u.blockedAt && <span className="chip chip-hidden">مسدود</span>}
                  {u.google && <span className="chip">گوگل</span>}
                </div>
                <p className="muted small"><span dir="ltr">{u.email}</span> · عضو از {timeAgo(u.createdAt)}</p>
                <p className="muted small">
                  {faNum(u.words)} رأی‌گیری · {faNum(u.suggestions)} پیشنهاد · {faNum(u.votes)} رأی
                  {u.reported > 0 && <> · <span className="warn-text">{faNum(u.reported)} گزارش روی رأی‌گیری‌هایش</span></>}
                </p>
              </div>
              {u.role !== 'admin' && u.id !== me?.id && (
                <div className="admin-row-actions">
                  <button className={`btn btn-sm ${u.blockedAt ? 'btn-ghost' : 'btn-danger'}`} onClick={() => block(u)}>
                    {u.blockedAt ? 'رفع مسدودی' : 'مسدود کن'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Words() {
  const [q, setQ] = useState('')
  const [data, reload, err] = useLoad(() => api.admin.words(q), [q])
  async function toggle(w) {
    await api.admin.hideWord(w.id, !w.hidden)
    reload()
  }
  return (
    <>
      <label className="search wide">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی واژه…" />
      </label>
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : (
        <div className="admin-list">
          {data.words.map((w) => (
            <div key={w.id} className={`card admin-row ${w.hidden ? 'blocked' : ''}`}>
              <div className="admin-row-main">
                <div className="admin-row-title">
                  <Link to={`/w/${w.id}`} className="strong-link">{w.term}</Link>
                  <KindBadge kind={w.kind} />
                  {w.hidden && <span className="chip chip-hidden">پنهان</span>}
                </div>
                <p className="muted small">
                  {w.author ? w.author.displayName : 'قند پارسی'} · {timeAgo(w.createdAt)} · {faNum(w.suggestionCount)} پیشنهاد · {faNum(w.voteCount)} رأی
                </p>
              </div>
              <div className="admin-row-actions">
                <button className={`btn btn-sm ${w.hidden ? 'btn-ghost' : 'btn-danger'}`} onClick={() => toggle(w)}>
                  {w.hidden ? 'نمایش دوباره' : 'پنهان کن'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Messages() {
  const [data, reload, err] = useLoad(api.admin.messages, [])
  async function mark(m) {
    await api.admin.readMessage(m.id, !m.isRead)
    reload()
  }
  return (
    <>
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : data.messages.length === 0 ? <div className="empty">هنوز پیامی نیومده.</div> : (
        <div className="admin-list">
          {data.messages.map((m) => (
            <div key={m.id} className={`card admin-row ${m.isRead ? 'read' : 'unread'}`}>
              <div className="admin-row-main">
                <div className="admin-row-title">
                  <strong>{m.name || 'بی‌نام'}</strong>
                  {m.user && <Link to={`/u/${m.user.username}`} className="chip">@{m.user.username}</Link>}
                  {m.email && <a href={`mailto:${m.email}`} dir="ltr" className="small">{m.email}</a>}
                </div>
                <p className="admin-msg">{m.body}</p>
                <p className="muted small">{timeAgo(m.createdAt)}</p>
              </div>
              <div className="admin-row-actions">
                <button className="btn btn-sm btn-ghost" onClick={() => mark(m)}>{m.isRead ? 'نخوانده' : 'خواندم'}</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export default function Admin() {
  const { user } = useAuth()
  const [tab, setTab] = useState('overview')
  if (user === undefined) return null
  if (!user?.isAdmin) return <div className="empty">این صفحه پیدا نشد.</div>
  const Panel = { overview: Overview, reports: Reports, users: Users, words: Words, messages: Messages }[tab]
  return (
    <div className="admin">
      <h1 className="page-title">مدیریت</h1>
      <div className="tabs scroll-x">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </div>
      <Panel go={setTab} />
    </div>
  )
}
