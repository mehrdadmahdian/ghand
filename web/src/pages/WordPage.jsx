import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, can, faNum, KINDS, linkSite, NOTE_KINDS, REPORT_REASONS, timeAgo } from '../api'
import { useAuth } from '../auth'
import { AuthorChip, Modal, termSize, UpButton, VoteButton } from '../components/ui'
import { AdultGate, AdultHiddenLine } from '../components/adult'
import { ShareSheet } from '../components/share'
import { takePendingVote } from '../pending'
import { TalkThread } from './Talk'

// A small "more" menu so rarely used actions don't crowd the page.
export function More({ label = 'کارهای دیگر', children }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  return (
    <div className="more" ref={ref}>
      <button className="icon-btn more-btn" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="currentColor" d="M6 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm6 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm6 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z" /></svg>
      </button>
      {open && <div className="more-pop" onClick={() => setOpen(false)}>{children}</div>}
    </div>
  )
}

export const Ico = {
  sugg: 'M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8l-4 4V5a1 1 0 0 1 1-1z',
  vote: 'M12 4 4 14h5v6h6v-6h5z',
  bell: 'M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3a1.5 1.5 0 0 0-3 0v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1z',
  talk: 'M3 5a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H8l-3 3v-3H4a1 1 0 0 1-1-1zm15 3h2a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-1v3l-3-3h-6a1 1 0 0 1-1-1v-2h6a3 3 0 0 0 3-3z',
  share: 'M18 16a3 3 0 0 0-2.4 1.2l-6.7-3.4a3 3 0 0 0 0-1.6l6.7-3.4A3 3 0 1 0 15 7l-6.7 3.4a3 3 0 1 0 0 3.2L15 17a3 3 0 1 0 3-1z',
}
export const Icon = ({ d, size = 15 }) => <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden><path fill="currentColor" d={d} /></svg>

// target: {suggestion} | {comment} | {note} | {} for the word itself.
export function ReportDialog({ word, target = {}, onClose }) {
  const { suggestion, comment, note: noteT } = target
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setErr('')
    try {
      await api.report(word.id, {
        reason, note,
        ...(suggestion ? { suggestionId: suggestion.id } : {}),
        ...(comment ? { commentId: comment.id } : {}),
        ...(noteT ? { noteId: noteT.id } : {}),
      })
      setSent(true)
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title={suggestion ? `گزارش پیشنهاد «${suggestion.text}»` : comment ? 'گزارش نوشته' : noteT ? (noteT.kind === 'link' ? 'گزارش پیوند' : 'گزارش شعر یا نقل‌قول') : `گزارش واژه‌ی «${word.term}»`} onClose={onClose}>
      {sent ? (
        <div className="center-text">
          <p>گزارش ثبت شد و بررسی می‌شود. ممنون.</p>
          <button className="btn btn-primary" onClick={onClose}>بستن</button>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          <p className="muted">مشکل چیست؟</p>
          <div className="radio-list">
            {Object.entries(REPORT_REASONS).map(([k, label]) => (
              <label key={k} className={`radio ${reason === k ? 'on' : ''}`}>
                <input type="radio" name="reason" value={k} checked={reason === k} onChange={() => setReason(k)} />
                {label}
              </label>
            ))}
          </div>
          <textarea className="input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="توضیح (اختیاری)" />
          {err && <p className="form-error">{err}</p>}
          <button className="btn btn-primary" disabled={!reason}>ثبت گزارش</button>
        </form>
      )}
    </Modal>
  )
}

export default function WordPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const [word, setWord] = useState(null)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [ex, setEx] = useState('')
  const [formErr, setFormErr] = useState('')
  const [sending, setSending] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [sharingPick, setSharingPick] = useState(null)
  const [reporting, setReporting] = useState(null) // report target when open
  const [noteForm, setNoteForm] = useState(null) // {id?, kind, body, source} while adding or editing
  const [linkForm, setLinkForm] = useState(null) // {id?, url, source, body} for an earlier discussion
  const [editing, setEditing] = useState(null) // suggestion being edited (author or staff)
  const [editWord, setEditWord] = useState(null) // the word being edited by its author
  const [followBusy, setFollowBusy] = useState(false)
  const [senseForm, setSenseForm] = useState(null) // {id?, label, context, mainLabel?, main?} while adding or editing a sense
  const [params, setParams] = useSearchParams()
  const [catEdit, setCatEdit] = useState(null) // {all, picked:Set} while staff pick categories

  const load = () => api.word(id).then(setWord).catch((e) => setError(e.message))
  useEffect(() => { setWord(null); load() }, [id, user?.id])
  // A vote tried as a guest is cast now that the person has signed in (launch item 5).
  useEffect(() => {
    if (!user?.emailVerified) return
    const p = takePendingVote(window.location.pathname)
    if (!p) return
    api.vote(p.suggestionId, p.value).then(load).catch(() => {})
  }, [user?.id])

  if (error) return <div className="empty">{error} <Link to="/">بازگشت به صفحه‌ی اصلی</Link></div>
  if (!word) return <div className="card skeleton tall" />
  if (word.gated) return <AdultGate onDone={load} />

  // A word has one or more senses; each has its own suggestions, votes and
  // «نیازی به جایگزین نیست». The chosen one is in ?m=.
  const senses = word.senses?.length ? word.senses : [{ id: 0, main: true, label: '', context: word.context, noNeed: word.noNeed, noNeedVotes: word.noNeedVotes, noNeedMine: word.noNeedMine }]
  const sense = senses.find((x) => String(x.id) === params.get('m')) || senses[0]
  const multi = senses.length > 1
  const pickSense = (sid) => setParams(sid === senses[0].id ? {} : { m: String(sid) }, { replace: true })
  const all = word.suggestions || []
  const suggestions = multi ? all.filter((s) => s.senseId === sense.id) : all
  const sentence = (sense.context || '').replace(/^(مثلاً?|نمونه)\s*[:：]\s*/, '')
  const modWords = can(user, 'words.moderate')
  const modSugg = can(user, 'suggestions.moderate')
  const isAuthor = (a) => !!user && !!a && a.username === user.username
  const ownWord = isAuthor(word.author)
  const totalVotes = all.reduce((n, s) => n + s.up + s.down, 0)
  const wordLocked = !modWords && totalVotes > 0
  // «نیازی به جایگزین نیست» is a standing option on every word, voted like a
  // suggestion and ranked with them.
  const nnVotes = sense.noNeedVotes || 0
  const positive = suggestions.reduce((n, s) => n + s.up, 0) + nnVotes
  const nnAt = suggestions.findIndex((s) => s.up < nnVotes)
  const rows = [...suggestions]
  rows.splice(nnAt === -1 ? rows.length : nnAt, 0, { nn: true, id: 'nn', up: nnVotes })
  const share = (s) => (positive ? Math.round((s.up / positive) * 100) : 0)
  const modTalk = can(user, 'talk.moderate')
  // The suggestion's own example sentence, written by a person (a swap into the
  // loanword's sentence is often wrong: «روی او کراش دارم» → «به او دلبسته‌ام»).
  const example = (s) => {
    if (!s.example) return null
    if (!s.example.includes(s.text)) return s.example
    return s.example.split(s.text).flatMap((p, i) => (i ? [<strong key={i}>{s.text}</strong>, p] : [p]))
  }
  const coin = word.kind === 'coin'

  function update(s) {
    setWord((w) => ({ ...w, suggestions: w.suggestions.map((x) => (x.id === s.id ? s : x)) }))
  }

  async function submit(e) {
    e.preventDefault()
    setFormErr('')
    setSending(true)
    try {
      await api.suggest(word.id, { text, note, example: ex, senseId: multi ? sense.id : 0 })
      setText('')
      setNote('')
      setEx('')
      await load()
    } catch (err) {
      setFormErr(err.message)
    } finally {
      setSending(false)
    }
  }

  function setNoNeed(r) {
    const patch = { noNeedVotes: r.up, noNeedMine: r.myVote, noNeed: r.noNeed }
    setWord((w) => ({
      ...w,
      ...(sense.main ? patch : {}),
      senses: w.senses?.map((x) => (x.id === sense.id ? { ...x, ...patch } : x)),
    }))
  }

  async function saveSense(e) {
    e.preventDefault()
    try {
      const f = senseForm
      if (f.id) {
        await api.editSense(f.id, { label: f.label, context: f.main ? '' : f.context })
        setSenseForm(null)
        await load()
      } else {
        const r = await api.addSense(word.id, { label: f.label, context: f.context, mainLabel: f.mainLabel || '' })
        setSenseForm(null)
        await load()
        pickSense(r.id)
      }
    } catch (err) {
      setSenseForm({ ...senseForm, err: err.message })
    }
  }

  async function removeSense() {
    if (!window.confirm(`معنی «${sense.label}» و پیشنهادهایش پاک شود؟`)) return
    try {
      await api.deleteSense(sense.id)
      setParams({}, { replace: true })
      load()
    } catch (err) {
      window.alert(err.message)
    }
  }

  async function toggleHidden() {
    await api.admin.hideWord(word.id, !word.hidden)
    load()
  }

  async function saveSuggestion(e) {
    e.preventDefault()
    try {
      const body = { text: editing.text, note: editing.note, example: editing.example }
      await (editing.own ? api.editSuggestion(editing.id, body) : api.admin.editSuggestion(editing.id, body))
      setEditing(null)
      load()
    } catch (err) {
      setEditing({ ...editing, err: err.message })
    }
  }

  async function toggleFollow() {
    if (!user) return
    setFollowBusy(true)
    try {
      const r = await api.follow(word.id, !word.following)
      setWord((w) => ({ ...w, ...r }))
    } finally {
      setFollowBusy(false)
    }
  }

  async function saveWord(e) {
    e.preventDefault()
    try {
      const body = { term: editWord.term, kind: editWord.kind, context: editWord.context }
      if (!modWords) body.termEn = editWord.termEn ?? ''
      await (modWords ? api.admin.editWord(word.id, body) : api.editWord(word.id, body))
      setEditWord(null)
      load()
    } catch (err) {
      setEditWord({ ...editWord, err: err.message })
    }
  }

  async function toggleOfficial(s) {
    await api.admin.editSuggestion(s.id, { official: !s.isOfficial })
    load()
  }

  async function removeSuggestion(s) {
    if (!window.confirm(`پیشنهاد «${s.text}» پاک شود؟`)) return
    await api.admin.deleteSuggestion(s.id)
    load()
  }

  async function saveNote(e) {
    e.preventDefault()
    try {
      const body = { kind: noteForm.kind, body: noteForm.body, source: noteForm.source }
      await (noteForm.id ? api.editNote(noteForm.id, body) : api.addNote(word.id, body))
      setNoteForm(null)
      load()
    } catch (err) {
      setNoteForm({ ...noteForm, err: err.message })
    }
  }

  async function saveLink(e) {
    e.preventDefault()
    try {
      const body = { kind: 'link', url: linkForm.url, source: linkForm.source, body: linkForm.body }
      await (linkForm.id ? api.editNote(linkForm.id, body) : api.addNote(word.id, body))
      setLinkForm(null)
      load()
    } catch (err) {
      setLinkForm({ ...linkForm, err: err.message })
    }
  }

  async function removeNote(n) {
    if (!window.confirm('این نوشته پاک شود؟')) return
    await api.deleteNote(n.id)
    load()
  }

  const notes = (word.notes || []).filter((n) => n.kind !== 'link')
  const links = (word.notes || []).filter((n) => n.kind === 'link')

  async function openCats() {
    try {
      const d = await api.categories()
      setCatEdit({ all: d.categories, picked: new Set((word.categories || []).map((c) => c.id)) })
    } catch {
      // The menu item simply does nothing if the list can't be loaded.
    }
  }
  function toggleCat(id) {
    const picked = new Set(catEdit.picked)
    picked.has(id) ? picked.delete(id) : picked.add(id)
    setCatEdit({ ...catEdit, picked, err: '' })
  }
  async function saveCats() {
    try {
      await api.admin.setWordCategories(word.id, [...catEdit.picked])
      setCatEdit(null)
      load()
    } catch (e) {
      setCatEdit({ ...catEdit, err: e.message })
    }
  }

  return (
    <div className="wp">
      <aside className="wp-side">
        <div className="wp-side-in">
          {(coin || word.hidden || sense.noNeed) && (
            <p className="wp-kind">
              {sense.noNeed && <span className="chip noneed-chip">نیازی به جایگزین نیست</span>}
              {coin && <span className="chip kind-chip" title={KINDS.coin.hint}>✦ {KINDS.coin.label}</span>}
              {word.hidden && <span className="chip chip-hidden">پنهان از همه</span>}
            </p>
          )}
          {editWord ? (
            <form className="wp-edit wp-edit-word" onSubmit={saveWord}>
              <label className="field">
                <span>واژه</span>
                <input className="input" value={editWord.term} maxLength={60} required disabled={wordLocked}
                  onChange={(e) => setEditWord({ ...editWord, term: e.target.value })} />
              </label>
              {!modWords && (
                <label className="field">
                  <span>شکل انگلیسی (اختیاری)</span>
                  <input className="input" dir="ltr" value={editWord.termEn ?? ''} maxLength={60} placeholder="e.g. comment"
                    onChange={(e) => setEditWord({ ...editWord, termEn: e.target.value })} />
                </label>
              )}
              <label className="field">
                <span>نوع</span>
                <select className="input" value={editWord.kind} disabled={wordLocked} onChange={(e) => setEditWord({ ...editWord, kind: e.target.value })}>
                  {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.pick}</option>)}
                </select>
              </label>
              {wordLocked && <p className="muted small">این واژه رأی گرفته؛ خود واژه و نوعش دیگر عوض نمی‌شود.</p>}
              <label className="field">
                <span>جمله‌ی نمونه</span>
                <textarea className="input" rows={3} maxLength={500} value={editWord.context} onChange={(e) => setEditWord({ ...editWord, context: e.target.value })} />
              </label>
              {editWord.err && <p className="form-error">{editWord.err}</p>}
              <div className="wp-edit-actions">
                <button className="btn btn-sm btn-primary">ذخیره</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditWord(null)}>انصراف</button>
              </div>
            </form>
          ) : (
            <>
              <h1 className={`wp-term ${termSize(word.term)}`}>{word.term}</h1>
              {word.termEn && <p className="wp-term-en" dir="ltr">{word.termEn}</p>}
              {multi && (
                <div className="sense-tabs" role="tablist" aria-label="معنی‌ها">
                  {senses.map((x) => (
                    <button key={x.id} role="tab" aria-selected={x.id === sense.id} className={x.id === sense.id ? 'on' : ''} onClick={() => pickSense(x.id)}>
                      {x.label || 'معنی اصلی'}
                    </button>
                  ))}
                </div>
              )}
              {senseForm ? (
                <form className="wp-edit sense-form" onSubmit={saveSense}>
                  {senseForm.askMain && (
                    <input className="input" value={senseForm.mainLabel} maxLength={40} required placeholder="نام معنی فعلی، نمونه: کار و جزئیات" aria-label="نام معنی فعلی"
                      onChange={(e) => setSenseForm({ ...senseForm, mainLabel: e.target.value })} />
                  )}
                  <input className="input" value={senseForm.label} maxLength={40} required={!senseForm.main} aria-label="نام معنی"
                    placeholder={senseForm.id ? 'نام این معنی' : 'نام معنی تازه، نمونه: عشق و شیفتگی'}
                    onChange={(e) => setSenseForm({ ...senseForm, label: e.target.value })} />
                  {!senseForm.main && (
                    <textarea className="input" rows={2} maxLength={500} value={senseForm.context} aria-label="جمله‌ی نمونه"
                      placeholder={`یک جمله با «${word.term}» در این معنی`}
                      onChange={(e) => setSenseForm({ ...senseForm, context: e.target.value })} />
                  )}
                  {senseForm.err && <p className="form-error">{senseForm.err}</p>}
                  <div className="wp-edit-actions">
                    <button className="btn btn-sm btn-primary">{senseForm.id ? 'ذخیره' : 'افزودن معنی'}</button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSenseForm(null)}>انصراف</button>
                  </div>
                </form>
              ) : sentence && <p className="wp-context">{sentence}</p>}
            </>
          )}
          {catEdit ? (
            <div className="wp-cats-edit">
              <div className="wp-cats" role="group" aria-label="دسته‌ها">
                {catEdit.all.map((c) => (
                  <button key={c.id} className={catEdit.picked.has(c.id) ? 'on' : ''} aria-pressed={catEdit.picked.has(c.id)} onClick={() => toggleCat(c.id)}>{c.name}</button>
                ))}
              </div>
              {catEdit.err && <p className="form-error">{catEdit.err}</p>}
              <div className="wp-edit-actions">
                <button className="btn btn-sm btn-primary" onClick={saveCats}>ذخیره</button>
                <button className="btn btn-sm btn-ghost" onClick={() => setCatEdit(null)}>انصراف</button>
              </div>
            </div>
          ) : word.categories?.length > 0 && (
            <p className="wp-cats">
              {word.categories.map((c) => <Link key={c.id} to={`/?cat=${c.slug}`}>{c.name}</Link>)}
            </p>
          )}
          <p className="wp-meta">
            <span title="پیشنهاد"><Icon d={Ico.sugg} />{faNum(all.length)}</span>
            <span title="رأی"><Icon d={Ico.vote} />{faNum(totalVotes)}</span>
            <span title="دنبال‌کننده"><Icon d={Ico.bell} />{faNum(word.followers || 0)}</span>
            <Link to={`/w/${word.id}/talk`} title="گفت‌وگو" className="wp-meta-link"><Icon d={Ico.talk} />{faNum(word.commentCount || 0)}</Link>
            <span className="wp-meta-by">
              {word.author ? <AuthorChip author={word.author} /> : 'قند پارسی'} · {timeAgo(word.createdAt)}{word.editedAt && ' · ویرایش‌شده'}
            </span>
          </p>
          <div className="wp-actions">
            {user ? (
              <button className={`btn btn-sm ${word.following ? 'btn-ghost' : 'btn-primary'}`} disabled={followBusy} onClick={toggleFollow} aria-pressed={word.following}>
                <Icon d={Ico.bell} />{word.following ? 'دنبال می‌کنی' : 'دنبال کردن'}
              </button>
            ) : (
              <Link to="/login" className="btn btn-sm btn-primary"><Icon d={Ico.bell} />دنبال کردن</Link>
            )}
            <Link to={`/w/${word.id}/talk`} className="btn btn-ghost btn-sm"><Icon d={Ico.talk} />گفت‌وگو</Link>
            <button className="btn btn-ghost btn-sm" onClick={() => setSharing(true)}><Icon d={Ico.share} />کارت</button>
            {user && (
              <More>
                {(ownWord || modWords) && !editWord && (
                  <button onClick={() => setEditWord({ term: word.term, termEn: word.termEn || '', kind: word.kind, context: word.context || '' })}>ویرایش واژه</button>
                )}
                {(ownWord || modWords) && word.senses && (
                  <button onClick={() => { setEditWord(null); setSenseForm({ label: '', context: '', mainLabel: '', askMain: !multi && !senses[0].label }) }}>افزودن معنای دیگر</button>
                )}
                {(ownWord || modWords) && multi && (
                  <button onClick={() => setSenseForm({ id: sense.id, main: sense.main, label: sense.label, context: sense.main ? '' : sense.context || '' })}>ویرایش این معنی</button>
                )}
                {(ownWord || modWords) && multi && !sense.main && <button className="danger" onClick={removeSense}>پاک کردن این معنی</button>}
                {modWords && !catEdit && <button onClick={openCats}>دسته‌ها</button>}
                {!ownWord && <button onClick={() => setReporting({})}>گزارش واژه</button>}
                {modWords && <button onClick={toggleHidden}>{word.hidden ? 'نمایش دوباره' : 'پنهان کن'}</button>}
                {modWords && <button onClick={() => api.admin.setWordAdult(word.id, !word.adult).then(load)}>{word.adult ? 'برداشتن ۱۸+' : '۱۸+ کن'}</button>}
              </More>
            )}
          </div>
        </div>
      </aside>

      <section className="wp-main">
        <h2 className="wp-h">{coin ? 'واژه‌های ساخته‌شده' : 'پیشنهادها'}</h2>
        {suggestions.length === 0 && <div className="empty">{sense.noNeed ? 'این واژه جایگزین لازم ندارد.' : 'هنوز پیشنهادی ثبت نشده.'}</div>}
        <ol className="wp-list">
          {rows.map((s, i) => s.nn ? (
            <li key="nn" className={`wp-item wp-nn ${i === 0 && nnVotes > 0 ? 'is-lead' : ''}`}>
              <span className="wp-rank">{faNum(i + 1)}</span>
              <div className="wp-body">
                <div className="wp-line">
                  <span className="wp-text">نیازی به جایگزین نیست</span>
                  <UpButton item={{ up: nnVotes, myVote: sense.noNeedMine }} label="رأی به نیازی به جایگزین نیست"
                    vote={(on) => api.setNoNeed(word.id, on, multi ? sense.id : 0)}
                    onChange={setNoNeed} />
                </div>
                <p className="wp-example">«{word.term}» خودش جاافتاده است و همین بس است.</p>
                <div className="wp-foot">
                  <div className="wp-bar"><span style={{ width: `${share(s)}%` }} /></div>
                  {positive > 0 && <span className="wp-pct">٪{faNum(share(s))}</span>}
                </div>
              </div>
            </li>
          ) : (
            <li key={s.id} className={`wp-item ${i === 0 && s.up > 0 ? 'is-lead' : ''}`}>
              <span className="wp-rank">{faNum(i + 1)}</span>
              <div className="wp-body">
                {editing?.id === s.id ? (
                  <form className="wp-edit" onSubmit={saveSuggestion}>
                    <input className="input" value={editing.text} maxLength={60} required disabled={editing.locked} onChange={(e) => setEditing({ ...editing, text: e.target.value })} aria-label="پیشنهاد" />
                    {editing.locked && <p className="muted small">این پیشنهاد رأی گرفته؛ خودش عوض نمی‌شود ولی جمله و توضیحش را می‌توانی عوض کنی.</p>}
                    <input className="input" value={editing.example} maxLength={300} placeholder="یک جمله با همین پیشنهاد" onChange={(e) => setEditing({ ...editing, example: e.target.value })} aria-label="جمله‌ی نمونه" />
                    <input className="input" value={editing.note} maxLength={300} placeholder="توضیح (اختیاری)" onChange={(e) => setEditing({ ...editing, note: e.target.value })} aria-label="توضیح" />
                    {editing.err && <p className="form-error">{editing.err}</p>}
                    <div className="wp-edit-actions">
                      <button className="btn btn-sm btn-primary">ذخیره</button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>انصراف</button>
                    </div>
                  </form>
                ) : (
                  <div className="wp-line">
                    <span className="wp-text">{s.text}</span>
                    <VoteButton suggestion={s} onChange={update} />
                  </div>
                )}
                {example(s) && <p className="wp-example">{example(s)}</p>}
                {s.note && <p className="wp-note">{s.note}</p>}
                <div className="wp-foot">
                  <div className="wp-bar"><span style={{ width: `${share(s)}%` }} /></div>
                  {positive > 0 && <span className="wp-pct">٪{faNum(share(s))}</span>}
                  <span className="wp-author">
                    {s.isOfficial ? 'پیشنهاد اولیه' : s.author ? <Link to={`/u/${s.author.username}`}>{s.author.displayName}</Link> : 'ناشناس'}
                    {s.editedAt && ' · ویرایش‌شده'}
                  </span>
                  {user && editing?.id !== s.id && (
                    <More label="کارهای این پیشنهاد">
                      {(isAuthor(s.author) || modSugg) && (
                        <button onClick={() => setEditing({ id: s.id, text: s.text, note: s.note || '', example: s.example || '', own: !modSugg, locked: !modSugg && s.up + s.down > 0 })}>ویرایش</button>
                      )}
                      {isAuthor(s.author) && <button onClick={() => { setSharingPick(s); setSharing(true) }}>ساخت کارت برای این پیشنهاد</button>}
                      {!isAuthor(s.author) && <button onClick={() => setReporting({ suggestion: s })}>گزارش پیشنهاد</button>}
                      {modSugg && <button onClick={() => api.admin.setSuggestionAdult(s.id, !s.adult).then(load)}>{s.adult ? 'برداشتن ۱۸+' : '۱۸+ کن'}</button>}
                      {modSugg && <button onClick={() => toggleOfficial(s)}>{s.isOfficial ? 'برداشتن «اولیه»' : 'پیشنهاد اولیه کن'}</button>}
                      {modSugg && <button className="danger" onClick={() => removeSuggestion(s)}>پاک کن</button>}
                    </More>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
        {word.adultHidden > 0 && <AdultHiddenLine count={word.adultHidden} onDone={load} />}

        <div className="wp-add">
          <h3>{coin ? 'واژه‌ی پیشنهادی تو' : 'معادل پیشنهادی تو'}</h3>
          {user && !user.emailVerified ? (
            <p className="muted">برای پیشنهاد دادن اول ایمیلت را تأیید کن (پیوند بالای صفحه).</p>
          ) : user ? (
            <form onSubmit={submit} className="wp-form">
              <div className="wp-form-row">
                <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={coin ? 'واژه یا عبارت تازه' : 'یک واژه یا یک عبارت'} maxLength={60} required />
                <button className="btn btn-primary" disabled={sending || !text.trim()}>{sending ? '…' : 'ثبت'}</button>
              </div>
              <input className="input" value={ex} onChange={(e) => setEx(e.target.value)} placeholder={sentence ? 'همان جمله با پیشنهاد تو، به فارسی روان (اختیاری)' : 'یک جمله با پیشنهاد تو (اختیاری)'} maxLength={300} />
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="توضیح کوتاه (اختیاری)" maxLength={300} />
              {formErr && <p className="form-error">{formErr}</p>}
            </form>
          ) : (
            <p className="muted">برای پیشنهاد دادن و رأی دادن <Link to="/login">وارد شو</Link>.</p>
          )}
        </div>

        <div className="wp-notes wp-links">
          <div className="wp-notes-head">
            <h2 className="wp-h">جاهای دیگر</h2>
            {user && !linkForm && <button className="btn btn-ghost btn-sm" onClick={() => setLinkForm({ url: '', source: '', body: '' })}>＋ افزودن پیوند</button>}
          </div>
          {linkForm && (
            <form className="wp-edit note-form" onSubmit={saveLink}>
              <input className="input" type="url" dir="ltr" required maxLength={500} value={linkForm.url} placeholder="https://…"
                onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })} aria-label="نشانی" />
              <input className="input" maxLength={120} value={linkForm.source} placeholder="عنوان (اختیاری)"
                onChange={(e) => setLinkForm({ ...linkForm, source: e.target.value })} aria-label="عنوان" />
              <textarea className="input" rows={2} maxLength={600} required value={linkForm.body}
                placeholder="آنجا چه گفتند و به چه رسیدند؟" onChange={(e) => setLinkForm({ ...linkForm, body: e.target.value })} aria-label="نتیجه" />
              {linkForm.err && <p className="form-error">{linkForm.err}</p>}
              <div className="wp-edit-actions">
                <button className="btn btn-sm btn-primary">{linkForm.id ? 'ذخیره' : 'ثبت'}</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setLinkForm(null)}>انصراف</button>
              </div>
            </form>
          )}
          {links.length === 0 && !linkForm && <p className="muted small">هنوز پیوندی به بحث‌های بیرون از اینجا نیامده.</p>}
          <ul className="note-list">
            {links.map((n) => (
              <li key={n.id} className="note note-link">
                <a className="link-title" href={n.url} target="_blank" rel="noopener noreferrer nofollow ugc">
                  <span className="note-kind">{linkSite(n.url)}</span>
                  <span>{n.source || linkSite(n.url)} ↗</span>
                </a>
                <p className="link-body">{n.body}</p>
                <div className="note-foot">
                  <UpButton item={n} vote={(on) => api.voteNote(n.id, on)}
                    onChange={(x) => setWord((w) => ({ ...w, notes: w.notes.map((y) => (y.id === x.id ? x : y)) }))} />
                  <span className="muted small">
                    {n.author && <Link to={`/u/${n.author.username}`}>{n.author.displayName}</Link>}{n.editedAt && ' · ویرایش‌شده'}
                  </span>
                  {user && (
                    <More label="کارهای این پیوند">
                      {(n.mine || modTalk) && <button onClick={() => setLinkForm({ id: n.id, url: n.url, source: n.source, body: n.body })}>ویرایش</button>}
                      {(n.mine || modTalk) && <button className="danger" onClick={() => removeNote(n)}>پاک کن</button>}
                      {!n.mine && <button onClick={() => setReporting({ note: n })}>گزارش</button>}
                    </More>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="wp-notes">
          <div className="wp-notes-head">
            <h2 className="wp-h">شعر و نقل‌قول</h2>
            {user && !noteForm && <button className="btn btn-ghost btn-sm" onClick={() => setNoteForm({ kind: 'poem', body: '', source: '' })}>＋ افزودن</button>}
          </div>
          {noteForm && (
            <form className="wp-edit note-form" onSubmit={saveNote}>
              <div className="seg seg-sm" role="radiogroup" aria-label="نوع">
                {Object.entries(NOTE_KINDS).map(([k, label]) => (
                  <button type="button" key={k} role="radio" aria-checked={noteForm.kind === k} className={noteForm.kind === k ? 'on' : ''} onClick={() => setNoteForm({ ...noteForm, kind: k })}>{label}</button>
                ))}
              </div>
              <textarea className="input" rows={noteForm.kind === 'poem' ? 3 : 2} maxLength={600} required value={noteForm.body}
                placeholder={noteForm.kind === 'poem' ? 'بیت یا مصراعی که این واژه یا معادلش در آن آمده' : noteForm.kind === 'quote' ? 'جمله‌ای از یک کتاب، روزنامه یا آدم شناخته‌شده' : 'نکته‌ای درباره‌ی کاربرد واژه'}
                onChange={(e) => setNoteForm({ ...noteForm, body: e.target.value })} />
              <input className="input" maxLength={120} value={noteForm.source} placeholder="شاعر یا منبع (اختیاری)" onChange={(e) => setNoteForm({ ...noteForm, source: e.target.value })} />
              {noteForm.err && <p className="form-error">{noteForm.err}</p>}
              <div className="wp-edit-actions">
                <button className="btn btn-sm btn-primary">{noteForm.id ? 'ذخیره' : 'ثبت'}</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNoteForm(null)}>انصراف</button>
              </div>
            </form>
          )}
          {notes.length === 0 && !noteForm && <p className="muted small">هنوز شعر یا نقل‌قولی برای این واژه نیامده.</p>}
          <ul className="note-list">
            {notes.map((n) => (
              <li key={n.id} className={`note note-${n.kind}`}>
                <span className="note-kind">{NOTE_KINDS[n.kind]}</span>
                <blockquote className="note-body">{n.body}</blockquote>
                <div className="note-foot">
                  <UpButton item={n} vote={(on) => api.voteNote(n.id, on)}
                    onChange={(x) => setWord((w) => ({ ...w, notes: w.notes.map((y) => (y.id === x.id ? x : y)) }))} />
                  {n.source && <span className="note-source">— {n.source}</span>}
                  <span className="muted small">
                    {n.author && <Link to={`/u/${n.author.username}`}>{n.author.displayName}</Link>}{n.editedAt && ' · ویرایش‌شده'}
                  </span>
                  {user && (
                    <More label="کارهای این نوشته">
                      {(n.mine || modTalk) && <button onClick={() => setNoteForm({ id: n.id, kind: n.kind, body: n.body, source: n.source })}>ویرایش</button>}
                      {(n.mine || modTalk) && <button className="danger" onClick={() => removeNote(n)}>پاک کن</button>}
                      {!n.mine && <button onClick={() => setReporting({ note: n })}>گزارش</button>}
                    </More>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="wp-talk" id="talk">
          <div className="wp-talk-head">
            <h2 className="section-title"><Icon d={Ico.talk} size={18} />گفت‌وگو{word.commentCount > 0 && <span className="muted"> · {faNum(word.commentCount)}</span>}</h2>
            <Link to={`/w/${word.id}/talk`} className="wp-talk-more">صفحه‌ی گفت‌وگو ←</Link>
          </div>
          <TalkThread word={word} onCount={(n) => setWord((w) => (w && w.commentCount !== n ? { ...w, commentCount: n } : w))} />
        </div>
      </section>

      {sharing && (
        <ShareSheet word={multi ? { ...word, context: sense.context, suggestions, noNeed: sense.noNeed, noNeedVotes: sense.noNeedVotes } : word} pick={sharingPick} onClose={() => { setSharing(false); setSharingPick(null) }}
          onStyleSaved={(cardColor, cardPattern, cardImage) => setWord((w) => ({ ...w, cardColor, cardPattern, cardImage }))} />
      )}
      {reporting && <ReportDialog word={word} target={reporting} onClose={() => setReporting(null)} />}
    </div>
  )
}
