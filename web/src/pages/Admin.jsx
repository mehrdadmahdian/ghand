import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, can, faNum, PERMISSIONS, REPORT_REASONS, timeAgo } from '../api'
import { useAuth } from '../auth'
import { Avatar, KindBadge } from '../components/ui'
import { THEMES, ThemePicker, useTheme } from '../theme'
import AdminDupes from './AdminDupes'
import AdminImages from './AdminImages'

// Each tab shows only to people who hold its permission; `super` tabs are for the CLI-made admin.
const TABS = [
  { key: 'overview', label: 'نمای کلی' },
  { key: 'queue', label: 'صف انتشار', perm: 'queue.manage' },
  { key: 'reports', label: 'گزارش‌ها', perm: 'reports.manage' },
  { key: 'users', label: 'کاربرها', perm: 'users.view' },
  { key: 'words', label: 'واژه‌ها', perm: 'words.moderate' },
  { key: 'dupes', label: 'تکراری‌ها', perm: 'words.moderate' },
  { key: 'cats', label: 'دسته‌ها', perm: 'words.moderate' },
  { key: 'messages', label: 'پیام‌ها', perm: 'messages.read' },
  { key: 'images', label: 'تصویرهای کارت', perm: 'images.manage' },
  { key: 'roles', label: 'نقش‌ها', super: true },
  { key: 'look', label: 'ظاهر', super: true },
  { key: 'log', label: 'گزارش کارها', super: true },
]

// Site look: the default colour theme for everyone who hasn't picked their own.
function Look() {
  const { site, setSiteTheme } = useTheme()
  const [msg, setMsg] = useState('')
  async function pick(t) {
    setMsg('')
    try {
      await setSiteTheme(t)
      setMsg(`طرح پیش‌فرض شد «${THEMES[t].label}».`)
    } catch (e) {
      setMsg(e.message)
    }
  }
  return (
    <section className="card admin-look">
      <h2 className="section-title">طرح رنگی پیش‌فرض</h2>
      <p className="muted">همه این طرح را می‌بینند، مگر کسانی که خودشان طرح دیگری انتخاب کرده‌اند (از پایین صفحه یا تنظیمات).</p>
      <ThemePicker value={site} onPick={pick} />
      {msg && <p className="small">{msg}</p>}
    </section>
  )
}

function useLoad(fn, deps) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const reload = () => fn().then(setData).catch((e) => setErr(e.message))
  useEffect(() => { setData(null); reload() }, deps)
  return [data, reload, err]
}

// Demo data, local builds only. The server reports enabled:false everywhere
// else, and then this card is not shown at all.
function DemoTools({ onDone }) {
  const [on, setOn] = useState(false)
  const [users, setUsers] = useState('1000')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.admin.demo().then((d) => setOn(!!d.enabled)).catch(() => setOn(false)) }, [])
  if (!on) return null

  async function run(fn, ok) {
    setMsg('')
    setBusy(true)
    try {
      await fn()
      setMsg(ok)
      onDone()
    } catch (e) {
      setMsg(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card form demo-tools">
      <h3>داده‌ی نمایشی</h3>
      <p className="muted small">فقط در نسخه‌ی محلی. این داده‌ها روی سایت زنده و در گیت نیستند و با «پاک‌سازی» کامل حذف می‌شوند.</p>
      <label>
        <span>تعداد کاربر نمایشی</span>
        <input className="input" type="number" min="0" max="20000" value={users} onChange={(e) => setUsers(e.target.value)} dir="ltr" />
      </label>
      <div className="admin-row-actions">
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(() => api.admin.seedDemo(Number(users)), 'داده‌ی نمایشی اضافه شد.')}>درج داده‌ی نمایشی</button>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => window.confirm('همه‌ی داده‌ی نمایشی حذف شود؟') && run(() => api.admin.wipeDemo(), 'داده‌ی نمایشی پاک شد.')}>پاک‌سازی</button>
      </div>
      {msg && <p className="queue-msg">{msg}</p>}
    </section>
  )
}

function Overview({ go, tabs }) {
  const { user } = useAuth()
  const [o, reload] = useLoad(api.admin.overview, [])
  const open = (tab) => tabs.some((t) => t.key === tab)
  if (!o) return <div className="card skeleton" />
  const tiles = [
    ['گزارش باز', o.openReports, 'reports', o.openReports > 0],
    ['واژه‌ی تکراری', o.pendingDupes, 'dupes', o.pendingDupes > 0],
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
    <>
      <div className="admin-tiles">
      {tiles.map(([label, n, tab, hot]) => (
        <button key={label} className={`card admin-tile ${hot ? 'hot' : ''}`} onClick={() => open(tab) && go(tab)} disabled={!open(tab)}>
          <span className="admin-tile-n">{faNum(n)}</span>
          <span className="muted">{label}</span>
        </button>
      ))}
      </div>
      {user?.isSuperAdmin && <DemoTools onDone={reload} />}
    </>
  )
}

function Reports() {
  const { user } = useAuth()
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
                  {r.suggestion && <span className="chip">پیشنهاد «{r.suggestion}»</span>}
                  {r.commentId && <span className="chip">گفت‌وگو</span>}
                  {r.noteId && <span className="chip">شعر یا نقل‌قول</span>}
                  <span className="chip chip-warn">{REPORT_REASONS[r.reason]}</span>
                  {r.openForWord > 1 && <span className="chip">{faNum(r.openForWord)} گزارش باز</span>}
                </div>
                {r.status !== 'open' && (
                  <p className="muted small">
                    {r.status === 'dismissed' ? 'ردشد' : 'رسیدگی شد'}
                    {r.resolvedBy && <> توسط <Link to={`/u/${r.resolvedBy.username}`}>{r.resolvedBy.displayName}</Link></>}
                    {r.resolvedAt && <> · {timeAgo(r.resolvedAt)}</>}
                    {r.wordHidden && ' · واژه پنهان شد'}
                  </p>
                )}
                {(r.comment || r.noteBody) && <p className="admin-quote">{r.comment || r.noteBody}</p>}
                {r.note && <p className="admin-note">«{r.note}»</p>}
                <p className="muted small">
                  از {r.reporter ? <Link to={`/u/${r.reporter.username}`}>{r.reporter.displayName}</Link> : 'کاربر پاک‌شده'} · {timeAgo(r.createdAt)}
                </p>
              </div>
              {r.status === 'open' && (
                <div className="admin-row-actions">
                  {r.suggestionId && <button className="btn btn-sm btn-danger" onClick={() => act(r.id, 'remove_suggestion')}>پاک‌کردن پیشنهاد</button>}
                  {(r.commentId || r.noteId) && can(user, 'talk.moderate') && <button className="btn btn-sm btn-danger" onClick={() => act(r.id, 'remove_talk')}>پاک‌کردن نوشته</button>}
                  <button className={`btn btn-sm ${r.suggestionId || r.commentId || r.noteId ? 'btn-ghost' : 'btn-danger'}`} onClick={() => act(r.id, 'hide')}>پنهان‌کردن واژه</button>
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

// useAct asks first (when there is a question), runs the call, then reports.
function useAct(reload) {
  const [msg, setMsg] = useState('')
  async function act(question, fn, done) {
    if (question && !window.confirm(question)) return
    setMsg('')
    try {
      await fn()
      if (done) setMsg(done)
      reload()
    } catch (e) {
      setMsg(e.message)
    }
  }
  return [act, msg]
}

function UserRow({ u, me, roles, reload, act }) {
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState(null)
  const staff = u.role === 'admin' || u.roleId
  const isSelf = u.id === me.id
  const manage = can(me, 'users.manage') && !isSelf && u.role !== 'admin' && (!u.roleId || me.isSuperAdmin)
  const name = `«${u.displayName}»`
  async function save(e) {
    e.preventDefault()
    await act(null, () => api.admin.editUser(u.id, edit), 'ذخیره شد.')
    setEdit(null)
  }
  return (
    <div className={`card admin-row ${u.blockedAt ? 'blocked' : ''} ${open ? 'is-open' : ''}`}>
      <Avatar user={u} size={40} />
      <div className="admin-row-main">
        <div className="admin-row-title">
          <Link to={`/u/${u.username}`} className="strong-link">{u.displayName}</Link>
          <span className="muted small" dir="ltr">@{u.username}</span>
          {u.role === 'admin' && <span className="chip chip-official">مدیر اصلی</span>}
          {u.roleName && <span className="chip chip-official">{u.roleName}</span>}
          {u.blockedAt && <span className="chip chip-hidden">مسدود</span>}
          {u.flaggedAt && <span className="chip chip-warn" title={u.flagNote || undefined}>مشکوک</span>}
          {u.google && <span className="chip">گوگل</span>}
        </div>
        <p className="muted small"><span dir="ltr">{u.email}</span> · عضو از {timeAgo(u.createdAt)}</p>
        <p className="muted small">
          {faNum(u.words)} واژه · {faNum(u.suggestions)} پیشنهاد · {faNum(u.votes)} رأی
          {u.reported > 0 && <> · <span className="warn-text">{faNum(u.reported)} گزارش روی واژه‌هایش</span></>}
        </p>
      </div>
      {(manage || (me.isSuperAdmin && !isSelf && u.role !== 'admin')) && (
        <div className="admin-row-actions">
          <button className="btn btn-sm btn-ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'بستن' : 'کارها'}</button>
        </div>
      )}
      {open && (
        <div className="admin-more">
          {me.isSuperAdmin && (
            <label className="admin-field">
              <span>نقش</span>
              <select className="input" value={u.roleId || ''} onChange={(e) => act(null, () => api.admin.assignRole(u.id, e.target.value ? Number(e.target.value) : null), 'نقش عوض شد.')}>
                <option value="">کاربر عادی</option>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
          )}
          {manage && (edit ? (
            <form className="admin-edit" onSubmit={save}>
              <input className="input" value={edit.displayName} maxLength={40} onChange={(e) => setEdit({ ...edit, displayName: e.target.value })} aria-label="نام" />
              <textarea className="input" rows={2} value={edit.bio} maxLength={300} onChange={(e) => setEdit({ ...edit, bio: e.target.value })} aria-label="معرفی" placeholder="معرفی" />
              {u.avatarUrl && (
                <label className="check"><input type="checkbox" checked={edit.clearAvatar} onChange={(e) => setEdit({ ...edit, clearAvatar: e.target.checked })} /> عکس نمایه برداشته شود</label>
              )}
              <div className="admin-row-actions">
                <button className="btn btn-sm btn-primary">ذخیره</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEdit(null)}>انصراف</button>
              </div>
            </form>
          ) : (
            <div className="admin-actions-grid">
              <button className="btn btn-sm btn-ghost" onClick={() => setEdit({ displayName: u.displayName, bio: u.bio || '', clearAvatar: false })}>ویرایش نام و معرفی</button>
              <button className="btn btn-sm btn-ghost" onClick={() => act(`${name} از همه‌ی دستگاه‌ها بیرون برود؟`, () => api.admin.signOut(u.id), 'از همه‌جا بیرون رفت.')}>خروج از همه‌جا</button>
              <FlagControl user={u} onDone={act} />
              <button className={`btn btn-sm ${u.blockedAt ? 'btn-ghost' : 'btn-danger'}`}
                onClick={() => act(u.blockedAt ? null : `${name} مسدود شود؟ از همه‌جا بیرون می‌رود و دیگر نمی‌تواند وارد شود.`, () => api.admin.block(u.id, !u.blockedAt), u.blockedAt ? 'مسدودی برداشته شد.' : 'مسدود شد.')}>
                {u.blockedAt ? 'رفع مسدودی' : 'مسدود کن'}
              </button>
              <button className="btn btn-sm btn-ghost" disabled={!u.votes} onClick={() => act(`همه‌ی ${faNum(u.votes)} رأی ${name} پاک شود؟ برگشت ندارد.`, () => api.admin.wipeVotes(u.id), 'رأی‌ها پاک شد.')}>پاک‌کردن رأی‌ها</button>
              <button className="btn btn-sm btn-ghost" disabled={!u.words && !u.suggestions} onClick={() => act(`همه‌ی واژه‌ها و پیشنهادهای ${name} پاک شود؟ برگشت ندارد.`, () => api.admin.deleteContent(u.id), 'نوشته‌ها پاک شد.')}>پاک‌کردن نوشته‌ها</button>
              <button className="btn btn-sm btn-danger" onClick={() => act(`حساب ${name} برای همیشه حذف شود؟ رأی‌هایش هم می‌رود؛ واژه‌ها و پیشنهادهایش بی‌نام می‌مانند.`, () => api.admin.deleteUser(u.id), 'حساب حذف شد.')}>حذف حساب</button>
            </div>
          ))}
          {staff && !me.isSuperAdmin && <p className="muted small">کار روی حساب مدیرها فقط از دست مدیر اصلی برمی‌آید.</p>}
        </div>
      )}
    </div>
  )
}

// Marks an account as suspicious with a short reason, or clears the mark.
function FlagControl({ user: u, onDone }) {
  const [note, setNote] = useState('')
  if (u.flaggedAt) {
    return (
      <span className="flag-control">
        {u.flagNote && <span className="muted small">«{u.flagNote}»</span>}
        <button className="btn btn-sm btn-ghost" onClick={() => onDone(null, () => api.admin.flagUser(u.id, false), 'نشانه برداشته شد.')}>برداشتن نشانه</button>
      </span>
    )
  }
  return (
    <form className="flag-control" onSubmit={(e) => { e.preventDefault(); onDone(null, () => api.admin.flagUser(u.id, true, note.trim()), 'نشانه گذاشته شد.'); setNote('') }}>
      <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="دلیل مشکوک بودن (اختیاری)" aria-label="دلیل مشکوک بودن" />
      <button className="btn btn-sm btn-ghost">نشانه‌گذاری مشکوک</button>
    </form>
  )
}

function Users() {
  const { user: me } = useAuth()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('')
  const [data, reload, err] = useLoad(() => api.admin.users(q, filter), [q, filter])
  const [rolesData] = useLoad(() => (me.isSuperAdmin ? api.admin.roles() : Promise.resolve({ roles: [] })), [])
  const [act, msg] = useAct(reload)
  return (
    <>
      <div className="admin-toolbar">
        <label className="search wide">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="نام، شناسه یا ایمیل" />
        </label>
        <div className="chips-row">
          {[['', 'همه'], ['staff', 'مدیرها'], ['blocked', 'مسدودها'], ['flagged', 'مشکوک‌ها']].map(([k, l]) => (
            <button key={k} className={`chip-btn ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
      </div>
      {msg && <p className="queue-msg">{msg}</p>}
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : data.users.length === 0 ? <div className="empty">کسی پیدا نشد.</div> : (
        <div className="admin-list">
          {data.users.map((u) => <UserRow key={u.id} u={u} me={me} roles={rolesData?.roles || []} reload={reload} act={act} />)}
        </div>
      )}
    </>
  )
}

function WordRow({ w, act }) {
  const [edit, setEdit] = useState(null)
  async function save(e) {
    e.preventDefault()
    await act(null, () => api.admin.editWord(w.id, edit), `«${edit.term}» ذخیره شد.`)
    setEdit(null)
  }
  return (
    <div className={`card admin-row ${w.hidden ? 'blocked' : ''}`}>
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
        <button className="btn btn-sm btn-ghost" onClick={() => setEdit(edit ? null : { term: w.term, kind: w.kind, context: w.context || '' })}>{edit ? 'بستن' : 'ویرایش'}</button>
        <button className="btn btn-sm btn-ghost" onClick={() => act(null, () => api.admin.hideWord(w.id, !w.hidden), w.hidden ? 'دوباره نمایش داده شد.' : 'پنهان شد.')}>
          {w.hidden ? 'نمایش دوباره' : 'پنهان کن'}
        </button>
        <button className="btn btn-sm btn-danger" onClick={() => act(`«${w.term}» با همه‌ی پیشنهادها و رأی‌هایش حذف شود؟ برگشت ندارد.`, () => api.admin.deleteWord(w.id), 'حذف شد.')}>حذف</button>
      </div>
      {edit && (
        <form className="admin-more admin-edit" onSubmit={save}>
          <div className="admin-edit-row">
            <input className="input" value={edit.term} maxLength={60} required onChange={(e) => setEdit({ ...edit, term: e.target.value })} aria-label="واژه" />
            <select className="input" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })} aria-label="نوع">
              <option value="find">معادل‌یابی</option>
              <option value="coin">واژه‌سازی</option>
            </select>
          </div>
          <textarea className="input" rows={2} value={edit.context} maxLength={500} placeholder="جمله‌ی نمونه" onChange={(e) => setEdit({ ...edit, context: e.target.value })} aria-label="جمله‌ی نمونه" />
          <div className="admin-row-actions">
            <button className="btn btn-sm btn-primary">ذخیره</button>
          </div>
        </form>
      )}
    </div>
  )
}

function Words() {
  const [q, setQ] = useState('')
  const [data, reload, err] = useLoad(() => api.admin.words(q), [q])
  const [act, msg] = useAct(reload)
  return (
    <>
      <label className="search wide">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی واژه یا پیشنهاد" />
      </label>
      <p className="muted small">پیشنهادهای هر واژه را از صفحه‌ی خود واژه ویرایش یا رسمی کن. طرح کارت را هم از دکمه‌ی «کارت» همان صفحه.</p>
      {msg && <p className="queue-msg">{msg}</p>}
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : (
        <div className="admin-list">
          {data.words.map((w) => <WordRow key={w.id} w={w} act={act} />)}
        </div>
      )}
    </>
  )
}

// The category list. Words are put into categories from each word's page.
function CategoryRow({ c, act }) {
  const [edit, setEdit] = useState(null)
  async function save(e) {
    e.preventDefault()
    await act(null, () => api.admin.updateCategory(c.id, edit), `«${edit.name}» ذخیره شد.`)
    setEdit(null)
  }
  return (
    <div className="card admin-row">
      {edit ? (
        <form className="admin-edit admin-cats" onSubmit={save}>
          <div className="admin-edit-row">
            <input className="input" value={edit.name} maxLength={40} required onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label="نام" />
            <input className="input" dir="ltr" value={edit.slug} maxLength={30} required pattern="[a-z0-9][a-z0-9\-]*" onChange={(e) => setEdit({ ...edit, slug: e.target.value })} aria-label="نشانی" />
          </div>
          <div className="admin-row-actions">
            <button className="btn btn-sm btn-primary">ذخیره</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEdit(null)}>انصراف</button>
          </div>
        </form>
      ) : (
        <>
          <div className="admin-row-main">
            <div className="admin-row-title">
              <Link to={`/?cat=${c.slug}`} className="strong-link">{c.name}</Link>
              <span className="muted small" dir="ltr">{c.slug}</span>
            </div>
            <p className="muted small">{faNum(c.count || 0)} واژه</p>
          </div>
          <div className="admin-row-actions">
            <button className="btn btn-sm btn-ghost" onClick={() => setEdit({ name: c.name, slug: c.slug })}>ویرایش</button>
            <button className="btn btn-sm btn-danger" onClick={() => act(`دسته‌ی «${c.name}» حذف شود؟ واژه‌ها سر جایشان می‌مانند.`, () => api.admin.deleteCategory(c.id), 'حذف شد.')}>حذف</button>
          </div>
        </>
      )}
    </div>
  )
}

function Categories() {
  const [data, reload, err] = useLoad(api.categories, [])
  const [act, msg] = useAct(reload)
  const [form, setForm] = useState({ name: '', slug: '' })
  async function add(e) {
    e.preventDefault()
    await act(null, () => api.admin.createCategory(form), `«${form.name}» ساخته شد.`)
    setForm({ name: '', slug: '' })
  }
  return (
    <>
      <form className="card admin-edit admin-cats" onSubmit={add}>
        <div className="admin-edit-row">
          <input className="input" value={form.name} maxLength={40} required placeholder="نام دسته" onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="نام دسته" />
          <input className="input" dir="ltr" value={form.slug} maxLength={30} required pattern="[a-z0-9][a-z0-9\-]*" placeholder="medicine" onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} aria-label="نشانی لاتین" />
          <button className="btn btn-sm btn-primary">افزودن</button>
        </div>
      </form>
      {msg && <p className="queue-msg">{msg}</p>}
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : (
        <div className="admin-list">
          {data.categories.map((c) => <CategoryRow key={c.id} c={c} act={act} />)}
        </div>
      )}
    </>
  )
}

function Roles() {
  const [data, reload, err] = useLoad(api.admin.roles, [])
  const [act, msg] = useAct(reload)
  const [form, setForm] = useState(null) // {id?, name, permissions:Set}
  async function save(e) {
    e.preventDefault()
    const body = { name: form.name, permissions: [...form.permissions] }
    await act(null, () => (form.id ? api.admin.updateRole(form.id, body) : api.admin.createRole(body)), `نقش «${form.name}» ذخیره شد.`)
    setForm(null)
  }
  const toggle = (p) => {
    const next = new Set(form.permissions)
    next.has(p) ? next.delete(p) : next.add(p)
    setForm({ ...form, permissions: next })
  }
  return (
    <div className="roles">
      <p className="muted">
        مدیر اصلی فقط از خط فرمان ساخته می‌شود (<code dir="ltr">api make-admin</code>) و همه‌ی دسترسی‌ها را دارد.
        اینجا نقش‌های دیگر را بساز و از برگه‌ی «کاربرها» به آدم‌ها بده.
      </p>
      {msg && <p className="queue-msg">{msg}</p>}
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : (
        <div className="admin-list">
          {data.roles.length === 0 && !form && <div className="empty">هنوز نقشی نساخته‌ای.</div>}
          {data.roles.map((r) => (
            <div key={r.id} className="card admin-row">
              <div className="admin-row-main">
                <div className="admin-row-title">
                  <strong>{r.name}</strong>
                  <span className="chip">{faNum(r.members)} نفر</span>
                </div>
                <p className="muted small">{r.permissions.length ? r.permissions.map((p) => PERMISSIONS[p] || p).join('، ') : 'بدون دسترسی'}</p>
              </div>
              <div className="admin-row-actions">
                <button className="btn btn-sm btn-ghost" onClick={() => setForm({ id: r.id, name: r.name, permissions: new Set(r.permissions) })}>ویرایش</button>
                <button className="btn btn-sm btn-danger" onClick={() => act(`نقش «${r.name}» حذف شود؟ ${r.members ? `${faNum(r.members)} نفر کاربر عادی می‌شوند.` : ''}`, () => api.admin.deleteRole(r.id), 'حذف شد.')}>حذف</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {form ? (
        <form className="card form role-form" onSubmit={save}>
          <h3>{form.id ? 'ویرایش نقش' : 'نقش تازه'}</h3>
          <input className="input" value={form.name} maxLength={40} required placeholder="نام نقش، مثل «ناظر محتوا»" onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="perm-list">
            {(data?.permissions || Object.keys(PERMISSIONS)).map((p) => (
              <label key={p} className="check">
                <input type="checkbox" checked={form.permissions.has(p)} onChange={() => toggle(p)} />
                <span>{PERMISSIONS[p] || p}</span>
              </label>
            ))}
          </div>
          <div className="admin-row-actions">
            <button className="btn btn-primary btn-sm" disabled={!form.name.trim()}>ذخیره</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(null)}>انصراف</button>
          </div>
        </form>
      ) : (
        <button className="btn btn-primary btn-sm" onClick={() => setForm({ name: '', permissions: new Set() })}>نقش تازه</button>
      )}
    </div>
  )
}

const LOG_LABELS = {
  'report.hide': 'گزارش را پذیرفت و واژه را پنهان کرد', 'report.dismiss': 'گزارش را رد کرد', 'report.remove_suggestion': 'گزارش را پذیرفت و پیشنهاد را پاک کرد',
  'report.remove_talk': 'گزارش را پذیرفت و نوشته را پاک کرد',
  'comment.edit': 'نوشته‌ای در گفت‌وگو را ویرایش کرد', 'comment.delete': 'نوشته‌ای در گفت‌وگو را پاک کرد',
  'note.edit': 'شعر یا نقل‌قولی را ویرایش کرد', 'note.delete': 'شعر یا نقل‌قولی را پاک کرد',
  'owner.word_edit': 'واژه‌ی خودش را ویرایش کرد', 'owner.suggestion_edit': 'پیشنهاد خودش را ویرایش کرد',
  'user.block': 'مسدود کرد', 'user.unblock': 'مسدودی را برداشت', 'user.signout': 'از همه‌جا بیرون کرد',
  'user.flag': 'حساب را مشکوک نشانه‌گذاری کرد', 'user.unflag': 'نشانه‌ی مشکوک را برداشت',
  'user.edit': 'نمایه را ویرایش کرد', 'user.wipe_votes': 'رأی‌ها را پاک کرد', 'user.delete_content': 'نوشته‌ها را پاک کرد',
  'user.delete': 'حساب را حذف کرد', 'user.role': 'نقش را عوض کرد',
  'word.hide': 'واژه را پنهان کرد', 'word.show': 'واژه را دوباره نشان داد', 'word.edit': 'واژه را ویرایش کرد',
  'word.delete': 'واژه را حذف کرد', 'word.card': 'طرح کارت را عوض کرد',
  'dupe.merge': 'واژه‌ی تکراری را با واژه‌ی موجود یکی کرد', 'dupe.add': 'واژه‌ی تکراری را جدا منتشر کرد',
  'suggestion.delete': 'پیشنهاد را حذف کرد', 'suggestion.edit': 'پیشنهاد را ویرایش کرد',
  'suggestion.official': 'پیشنهاد را رسمی کرد', 'suggestion.unofficial': 'پیشنهاد را از رسمی درآورد',
  'role.create': 'نقش ساخت', 'role.update': 'نقش را ویرایش کرد', 'role.delete': 'نقش را حذف کرد',
  'queue.publish': 'از صف منتشر کرد', 'queue.front': 'در صف جلو انداخت', 'queue.remove': 'از صف برداشت',
  'queue.add': 'به صف اضافه کرد', 'image.upload': 'تصویر کارت اضافه کرد', 'image.edit': 'تصویر کارت را ویرایش کرد', 'image.order': 'ترتیب تصویرهای کارت را عوض کرد', 'image.delete': 'تصویر کارت را پاک کرد', 'queue.pace': 'تعداد انتشار روزانه را عوض کرد', 'site.theme': 'طرح رنگی پیش‌فرض را عوض کرد',
  'category.create': 'دسته ساخت', 'category.edit': 'دسته را ویرایش کرد', 'category.delete': 'دسته را حذف کرد', 'word.categories': 'دسته‌های واژه را عوض کرد',
}

const faId = (n) => new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(n)

function Log() {
  const [data, , err] = useLoad(() => api.admin.log(), [])
  const target = (e) => {
    if (!e.targetId) return null
    if (e.targetType === 'word') return <Link to={`/w/${e.targetId}`}>واژه‌ی {faId(e.targetId)}</Link>
    return <span>{{ user: 'کاربر', suggestion: 'پیشنهاد', report: 'گزارش', role: 'نقش', comment: 'نوشته', note: 'شعر/نقل‌قول', image: 'تصویر', category: 'دسته' }[e.targetType] || e.targetType} {faId(e.targetId)}</span>
  }
  return (
    <>
      {err && <p className="form-error">{err}</p>}
      {!data ? <div className="card skeleton" /> : data.entries.length === 0 ? <div className="empty">هنوز کاری ثبت نشده.</div> : (
        <ol className="log-list">
          {data.entries.map((e) => (
            <li key={e.id}>
              <time className="muted small">{new Date(e.createdAt).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })}</time>
              <span><strong>{e.actor ? e.actor.displayName : 'حساب حذف‌شده'}</strong> {LOG_LABELS[e.action] || e.action} {target(e)}{e.detail && <span className="muted"> · {e.detail}</span>}</span>
            </li>
          ))}
        </ol>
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
          <input className="input" placeholder="واژه (نمونه: پادکست)" value={form.term} maxLength={60} required onChange={(e) => setForm({ ...form, term: e.target.value })} />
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
  const tabs = TABS.filter((t) => (t.super ? user.isSuperAdmin : !t.perm || can(user, t.perm)))
  const Panel = { overview: Overview, queue: Queue, reports: Reports, users: Users, words: Words, dupes: AdminDupes, cats: Categories, messages: Messages, images: AdminImages, roles: Roles, look: Look, log: Log }[tab]
  return (
    <div className="admin">
      <h1 className="page-title">مدیریت</h1>
      <p className="muted small admin-whoami">{user.isSuperAdmin ? 'مدیر اصلی · همه‌ی دسترسی‌ها' : `نقش: ${user.roleName}`}</p>
      <div className="tabs scroll-x">
        {tabs.map((t) => (
          <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </div>
      <Panel go={setTab} tabs={tabs} />
    </div>
  )
}
