import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, can, faNum, timeAgo } from '../api'
import { useAuth } from '../auth'
import { Avatar, UpButton } from '../components/ui'
import { More, ReportDialog } from './WordPage'
import { AdultGate } from '../components/adult'

// A word's discussion: a thread under the word, and the same thread on its
// own page. Comments are flat with one level of replies.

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

// The thread itself: write box, comments and replies. Used on the word page
// and on the discussion page. onCount reports the number of live comments.
export function TalkThread({ word, onCount }) {
  const { user } = useAuth()
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const [replying, setReplying] = useState(null)
  const [reporting, setReporting] = useState(null)

  const reload = () => api.comments(word.id).then((d) => setList(d.comments)).catch((e) => setError(e.message))
  useEffect(() => { setList(null); reload() }, [word.id, user?.id])
  useEffect(() => { if (list) onCount?.(list.filter((c) => !c.deleted).length) }, [list])

  if (error) return <p className="form-error">{error}</p>
  if (!list) return <div className="card skeleton" />

  const modTalk = can(user, 'talk.moderate')
  const tops = list.filter((c) => !c.parentId)
  const replies = (pid) => list.filter((c) => c.parentId === pid)
  const onVoted = (c) => setList((l) => l.map((x) => (x.id === c.id ? c : x)))
  const props = { word, user, modTalk, replying, setReplying, reload, onVoted, onReport: (c) => setReporting({ comment: c }) }

  return (
    <>
      {user ? (
        <Composer placeholder="نظرت درباره‌ی این واژه و پیشنهادهایش" onSend={async (body) => { await api.comment(word.id, body); reload() }} />
      ) : (
        <p className="muted">برای نوشتن در گفت‌وگو <Link to="/login">وارد شو</Link>.</p>
      )}

      {tops.length === 0 && <p className="muted small talk-empty">هنوز کسی چیزی ننوشته.</p>}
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
    </>
  )
}

export default function Talk() {
  const { id } = useParams()
  const [word, setWord] = useState(null)
  const [count, setCount] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setWord(null)
    setCount(null)
    api.word(id).then(setWord).catch((e) => setError(e.message))
  }, [id])

  if (error) return <div className="empty">{error} <Link to="/">بازگشت به صفحه‌ی اصلی</Link></div>
  if (!word) return <div className="card skeleton tall" />
  if (word.gated) return <AdultGate onDone={() => api.word(id).then(setWord)} />

  return (
    <div className="narrow-page talk">
      <Link to={`/w/${word.id}`} className="talk-back">→ {word.term}</Link>
      <h1 className="page-title">گفت‌وگو درباره‌ی «{word.term}»</h1>
      {count > 0 && <p className="muted small">{faNum(count)} نوشته</p>}
      <TalkThread word={word} onCount={setCount} />
    </div>
  )
}
