import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, faNum, timeAgo } from '../api'
import { useAuth } from '../auth'
import { Avatar, SubscribeBox, Vote, WordCard } from '../components/ui'

export default function Profile() {
  const { username } = useParams()
  const { user: me, setUser } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('suggestions')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ displayName: '', bio: '' })
  const [formErr, setFormErr] = useState('')

  useEffect(() => {
    setData(null)
    api.profile(username).then(setData).catch((e) => setError(e.message))
  }, [username, me?.id])

  if (error) return <div className="empty">{error}</div>
  if (!data) return <div className="card skeleton tall" />

  const { user, words, suggestions } = data
  const isMe = me && me.id === user.id
  const score = suggestions.reduce((n, s) => n + s.score, 0)

  async function save(e) {
    e.preventDefault()
    setFormErr('')
    try {
      const d = await api.updateMe(form)
      setUser(d.user)
      setData((x) => ({ ...x, user: d.user }))
      setEditing(false)
    } catch (err) {
      setFormErr(err.message)
    }
  }

  return (
    <div className="profile">
      <section className="card profile-card">
        <Avatar user={user} size={84} />
        <div className="profile-info">
          {editing ? (
            <form onSubmit={save} className="form">
              <input className="input" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} maxLength={40} required />
              <textarea className="input" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="دو کلمه از خودت بگو" maxLength={160} rows={2} />
              {formErr && <p className="form-error">{formErr}</p>}
              <div className="row">
                <button className="btn btn-primary btn-sm">ذخیره</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>انصراف</button>
              </div>
            </form>
          ) : (
            <>
              <h1 className="profile-name">{user.displayName}</h1>
              <p className="handle" dir="ltr">@{user.username}</p>
              {user.bio && <p className="bio">{user.bio}</p>}
              <p className="muted small">عضو از {timeAgo(user.createdAt)}</p>
              {isMe && (
                <button className="btn btn-ghost btn-sm" onClick={() => { setForm({ displayName: user.displayName, bio: user.bio }); setEditing(true) }}>
                  ویرایش نمایه
                </button>
              )}
            </>
          )}
        </div>
        <dl className="stats compact">
          <div><dt>رأی‌گیری</dt><dd>{faNum(words.length)}</dd></div>
          <div><dt>پیشنهاد</dt><dd>{faNum(suggestions.length)}</dd></div>
          <div><dt>امتیاز</dt><dd>{faNum(score)}</dd></div>
        </dl>
      </section>

      {isMe && <div className="profile-sub"><SubscribeBox compact /></div>}

      <div className="tabs">
        <button className={tab === 'suggestions' ? 'on' : ''} onClick={() => setTab('suggestions')}>پیشنهادها</button>
        <button className={tab === 'words' ? 'on' : ''} onClick={() => setTab('words')}>رأی‌گیری‌ها</button>
      </div>

      {tab === 'words' ? (
        words.length ? (
          <div className="grid">{words.map((w) => <WordCard key={w.id} word={w} />)}</div>
        ) : <div className="empty">هنوز واژه‌ای وسط نذاشته.</div>
      ) : suggestions.length ? (
        <ol className="sugg-list">
          {suggestions.map((s) => (
            <li key={s.id} className="card sugg">
              <Vote suggestion={s} onChange={(n) => setData((d) => ({ ...d, suggestions: d.suggestions.map((x) => (x.id === n.id ? n : x)) }))} />
              <div className="sugg-body">
                <div className="sugg-head">
                  <span className="sugg-text">{s.text}</span>
                  <span className="muted">به‌جای</span>
                  <Link to={`/w/${s.wordId}`} className="term-link">{s.wordTerm}</Link>
                </div>
                {s.note && <p className="sugg-note">{s.note}</p>}
              </div>
            </li>
          ))}
        </ol>
      ) : <div className="empty">هنوز پیشنهادی نداده.</div>}
    </div>
  )
}
