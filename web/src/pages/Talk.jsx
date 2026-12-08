import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, can, faNum, timeAgo } from '../api'
import { useAuth } from '../auth'
import { Avatar, UpButton } from '../components/ui'
import { More, ReportDialog } from './WordPage'

// A word's discussion, on its own page so the word page stays short.
// Comments are flat with one level of replies.

function Composer({ placeholder, onSend, onCancel, initial = '', autoFocus = false, submitLabel = 'بفرست' }) {
  const [body, setBody] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await onSend(body)
      setBody('')
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="talk-compose" onSubmit={submit}>
      <textarea className="input" rows={3} maxLength={2000} value={body} placeholder={placeholder} autoFocus={autoFocus}
        onChange={(e) => setBody(e.target.value)} />
      {err && <p className="form-error">{err}</p>}
      <div className="wp-edit-actions">
        <button className="btn btn-sm btn-primary" disabled={busy || !body.trim()}>{busy ? '…' : submitLabel}</button>
        {onCancel && <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>انصراف</button>}
      </div>
    </form>
  )
}

function Comment({ c, word, user, modTalk, replying, setReplying, reload, onReport, onVoted, isReply = false }) {
  const [editing, setEditing] = useState(false)
  if (c.deleted) return <div className="talk-c talk-c-deleted">این نوشته پاک شده.</div>
  async function remove() {
    if (!window.confirm('این نوشته پاک شود؟')) return
    await api.deleteComment(c.id)
    reload()
  }
  return (
    <div className="talk-c">
      <div className="talk-c-head">
        {c.author ? (
          <Link to={`/u/${c.author.username}`} className="talk-who"><Avatar user={c.author} size={26} />{c.author.displayName}</Link>
        ) : <span className="talk-who">حساب حذف‌شده</span>}
        <span className="muted small">{timeAgo(c.createdAt)}{c.editedAt && ' · ویرایش‌شده'}</span>
        {user && (
          <More label="کارهای این نوشته">
            {(c.mine || modTalk) && <button onClick={() => setEditing(true)}>ویرایش</button>}
            {(c.mine || modTalk) && <button className="danger" onClick={remove}>پاک کن</button>}
            {!c.mine && <button onClick={() => onReport(c)}>گزارش</button>}
          </More>
        )}
      </div>
      {editing ? (
        <Composer initial={c.body} autoFocus submitLabel="ذخیره" onCancel={() => setEditing(false)}
          onSend={async (body) => { await api.editComment(c.id, body); setEditing(false); reload() }} />
      ) : (
        <p className="talk-body">{c.body}</p>
      )}
      {!editing && (
        <div className="talk-c-foot">
          <UpButton item={c} vote={(on) => api.voteComment(c.id, on)} onChange={onVoted} />
          {user && !isReply && replying !== c.id && (
            <button className="talk-reply-btn" onClick={() => setReplying(c.id)}>جواب</button>
          )}
        </div>
      )}
    </div>
  )
}

export default function Talk() {
  const { id } = useParams()
  const { user } = useAuth()
  const [word, setWord] = useState(null)
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const [replying, setReplying] = useState(null)
  const [reporting, setReporting] = useState(null)

  const reload = () => api.comments(id).then((d) => setList(d.comments)).catch((e) => setError(e.message))
  useEffect(() => {
    setWord(null)
    setList(null)
    api.word(id).then(setWord).catch((e) => setError(e.message))
    reload()
  }, [id, user?.id])

  if (error) return <div className="empty">{error} <Link to="/">بازگشت به صفحه‌ی اصلی</Link></div>
  if (!word || !list) return <div className="card skeleton tall" />

  const modTalk = can(user, 'talk.moderate')
  const tops = list.filter((c) => !c.parentId)
  const replies = (pid) => list.filter((c) => c.parentId === pid)
  const live = list.filter((c) => !c.deleted).length
  const onVoted = (c) => setList((l) => l.map((x) => (x.id === c.id ? c : x)))
  const props = { word, user, modTalk, replying, setReplying, reload, onVoted, onReport: (c) => setReporting({ comment: c }) }

  return (
    <div className="narrow-page talk">
      <Link to={`/w/${word.id}`} className="talk-back">→ {word.term}</Link>
      <h1 className="page-title">گفت‌وگو درباره‌ی «{word.term}»</h1>
      <p className="muted small">{live ? `${faNum(live)} نوشته` : 'هنوز کسی چیزی ننوشته.'}</p>

      {user ? (
        <Composer placeholder="نظرت درباره‌ی این واژه و پیشنهادهایش" onSend={async (body) => { await api.comment(word.id, body); reload() }} />
      ) : (
        <p className="muted">برای نوشتن در گفت‌وگو <Link to="/login">وارد شو</Link>.</p>
      )}

      <ul className="talk-list">
        {tops.map((c) => (
          <li key={c.id}>
            <Comment c={c} {...props} />
            {(replies(c.id).length > 0 || replying === c.id) && (
              <ul className="talk-replies">
                {replies(c.id).map((r) => <li key={r.id}><Comment c={r} {...props} isReply /></li>)}
                {replying === c.id && (
                  <li>
                    <Composer autoFocus placeholder="جوابت" onCancel={() => setReplying(null)}
                      onSend={async (body) => { await api.comment(word.id, body, c.id); setReplying(null); reload() }} />
                  </li>
                )}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {reporting && <ReportDialog word={word} target={reporting} onClose={() => setReporting(null)} />}
    </div>
  )
}
