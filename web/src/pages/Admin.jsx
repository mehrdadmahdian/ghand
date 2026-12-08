import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, faNum, REPORT_REASONS, timeAgo } from '../api'
import { useAuth } from '../auth'
import { Avatar, KindBadge } from '../components/ui'

const TABS = [
  { key: 'overview', label: 'نمای کلی' },
  { key: 'queue', label: 'صف انتشار' },
  { key: 'reports', label: 'گزارش‌ها' },
  { key: 'users', label: 'کاربرها' },
  { key: 'words', label: 'واژه‌ها' },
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
    ['واژه', o.words, 'words'],
    ['واژه‌ی تازه (۷ روز)', o.newWordsWeek, 'words'],
    ['پیشنهاد', o.suggestions],
    ['رأی', o.votes],
    ['مسدود', o.blocked, 'users'],
    ['پنهان', o.hidden, 'words'],
    ['در صف انتشار', o.queued, 'queue'],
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
                  {faNum(u.words)} واژه · {faNum(u.suggestions)} پیشنهاد · {faNum(u.votes)} رأی
                  {u.reported > 0 && <> · <span className="warn-text">{faNum(u.reported)} گزارش روی واژه‌هایش</span></>}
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

function Queue() {
  const [data, reload, err] = useLoad(api.admin.queue, [])
  const [perDay, setPerDay] = useState('')
  const [form, setForm] = useState({ term: '', kind: 'find', context: '', suggestions: '' })
  const [bulk, setBulk] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setPerDay(String(data.perDay)) }, [data?.perDay])

  async function run(fn, ok) {
    setMsg('')
    setBusy(true)
    try {
      const r = await fn()
      setMsg(typeof ok === 'function' ? ok(r) : ok)
      reload()
      return true
    } catch (e) {
      setMsg(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }
  const report = (r) => `${faNum(r.added)} واژه به صف اضافه شد.` + (r.skipped?.length ? ` رد شده: ${r.skipped.join('، ')}` : '')

  async function addOne(e) {
    e.preventDefault()
    const word = { ...form, suggestions: form.suggestions.split(/[،,\n]/).map((x) => x.trim()).filter(Boolean) }
    if (await run(() => api.admin.queueAdd([word]), report)) setForm({ term: '', kind: form.kind, context: '', suggestions: '' })
  }
  async function addBulk(e) {
    e.preventDefault()
    let words
    try { words = JSON.parse(bulk) } catch { setMsg('JSON معتبر نیست.'); return }
    if (!Array.isArray(words)) { setMsg('باید یک آرایه باشد.'); return }
    if (await run(() => api.admin.queueAdd(words), report)) setBulk('')
  }
  const fmt = (t) => new Date(t).toLocaleString('fa-IR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })

  return (
    <div className="queue">
      <section className="queue-settings card">
        <form className="queue-rate" onSubmit={(e) => { e.preventDefault(); run(() => api.admin.queueSettings(Number(perDay)), 'ذخیره شد.') }}>
          <label>
            <span>تعداد انتشار در روز</span>
            <input className="input" type="number" min="0" max="100" value={perDay} onChange={(e) => setPerDay(e.target.value)} dir="ltr" />
          </label>
          <button className="btn btn-primary btn-sm" disabled={busy}>ذخیره</button>
        </form>
        {data && (
          <p className="muted small">
            {data.perDay === 0 ? 'انتشار خودکار متوقف است.' : `هر ${faNum(Math.round((24 * 60) / data.perDay))} دقیقه یک واژه.`}
            {' '}{data.nextAt ? `انتشار بعدی: ${fmt(data.nextAt)}.` : data.words.length === 0 ? 'صف خالی است.' : ''}
            {' '}پیش‌فرض از تنظیمات سرور: {faNum(data.defaultPerDay)}.
          </p>
        )}
      </section>

      {msg && <p className="queue-msg">{msg}</p>}
      {err && <p className="form-error">{err}</p>}

      <h2 className="section-title">در صف {data && <span className="count">{faNum(data.words.length)}</span>}</h2>
      {!data ? <div className="card skeleton" /> : data.words.length === 0 ? <div className="empty">صف خالی است.</div> : (
        <ol className="queue-list">
          {data.words.map((w, i) => (
            <li key={w.id} className="queue-item">
              <span className="queue-n">{faNum(i + 1)}</span>
              <div className="queue-body">
                <div className="queue-title">
                  <strong>{w.term}</strong>
                  <KindBadge kind={w.kind} />
                </div>
                {w.suggestions.length > 0 && <p className="queue-sugg">{w.suggestions.join('، ')}</p>}
                {w.context && <p className="muted small">{w.context}</p>}
              </div>
              <div className="admin-row-actions">
                <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => run(() => api.admin.queuePublish(w.id), `«${w.term}» منتشر شد.`)}>انتشار حالا</button>
                {i > 0 && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => run(() => api.admin.queueFront(w.id), `«${w.term}» نفر بعدی صف شد.`)}>بعدی باشد</button>}
                <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => window.confirm(`«${w.term}» از صف حذف شود؟`) && run(() => api.admin.queueRemove(w.id), 'حذف شد.')}>حذف</button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="queue-forms">
        <form className="card form" onSubmit={addOne}>
          <h3>افزودن یک واژه</h3>
          <input className="input" placeholder="واژه، مثلاً پادکست" value={form.term} maxLength={60} required onChange={(e) => setForm({ ...form, term: e.target.value })} />
          <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="find">معادل‌یابی</option>
            <option value="coin">واژه‌سازی</option>
          </select>
          <input className="input" placeholder="جمله‌ی نمونه (اختیاری)" value={form.context} maxLength={500} onChange={(e) => setForm({ ...form, context: e.target.value })} />
          <input className="input" placeholder="پیشنهادها، با ویرگول جدا شوند" value={form.suggestions} onChange={(e) => setForm({ ...form, suggestions: e.target.value })} />
          <button className="btn btn-primary btn-sm" disabled={busy || !form.term.trim()}>به صف اضافه کن</button>
        </form>
        <form className="card form" onSubmit={addBulk}>
          <h3>افزودن فهرست (JSON)</h3>
          <textarea className="input" rows={6} dir="ltr" value={bulk} onChange={(e) => setBulk(e.target.value)}
            placeholder={'[{"term": "پادکست", "kind": "find", "context": "", "suggestions": ["پادپخش"]}]'} />
          <button className="btn btn-primary btn-sm" disabled={busy || !bulk.trim()}>بارگذاری</button>
        </form>
      </div>
    </div>
  )
}

export default function Admin() {
  const { user } = useAuth()
  const [tab, setTab] = useState('overview')
  if (user === undefined) return null
  if (!user?.isAdmin) return <div className="empty">این صفحه پیدا نشد.</div>
  const Panel = { overview: Overview, queue: Queue, reports: Reports, users: Users, words: Words, messages: Messages }[tab]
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
