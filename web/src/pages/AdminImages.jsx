import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, cardImageURL, faNum } from '../api'
import { loadLibrary } from '../components/share'

// The share-card picture library: upload, tag, order, hide and delete.
// Uploads are checked and re-encoded on the server (EXIF and GPS dropped).
const FRAMES = [
  { key: 'post', label: 'پست', ratio: '1080 / 1350' },
  { key: 'story', label: 'استوری', ratio: '1080 / 1920' },
  { key: 'wide', label: 'عریض', ratio: '1600 / 900' },
]
const NONE = 'بی‌دسته'

export default function AdminImages() {
  const [images, setImages] = useState(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [cat, setCat] = useState('')
  const [editing, setEditing] = useState(null)
  const reload = () => api.admin.cardImages().then((d) => { setImages(d.images); loadLibrary(true) }).catch((e) => setErr(e.message))
  useEffect(() => { reload() }, [])

  const cats = useMemo(() => [...new Set((images || []).map((i) => i.category || NONE))], [images])
  const shown = (images || []).filter((i) => !cat || (i.category || NONE) === cat)

  async function move(img, dir) {
    const ids = images.map((i) => i.id)
    const at = ids.indexOf(img.id), to = at + dir
    if (to < 0 || to >= ids.length) return
    ;[ids[at], ids[to]] = [ids[to], ids[at]]
    setImages(ids.map((id) => images.find((i) => i.id === id)))
    try { await api.admin.orderCardImages(ids) } catch (e) { setErr(e.message); reload() }
  }

  async function patch(img, b) {
    setErr('')
    try { await api.admin.editCardImage(img.id, b); await reload() } catch (e) { setErr(e.message) }
  }

  async function remove(img) {
    const uses = img.uses ? ` ${faNum(img.uses)} واژه این تصویر را دارند و به رنگ خودشان برمی‌گردند.` : ''
    if (!window.confirm(`این تصویر برای همیشه پاک شود؟${uses}`)) return
    try { await api.admin.deleteCardImage(img.id); setEditing(null); await reload(); setMsg('پاک شد.') } catch (e) { setErr(e.message) }
  }

  return (
    <>
      <Uploader cats={cats.filter((c) => c !== NONE)} onDone={(n, failed) => { reload(); setMsg(`${faNum(n)} تصویر اضافه شد.${failed ? ` ${faNum(failed)} تصویر رد شد.` : ''}`) }} onError={setErr} />
      {err && <p className="form-error">{err}</p>}
      {msg && <p className="small">{msg}</p>}
      {cats.length > 1 && (
        <div className="lib-cats">
          <button className={!cat ? 'on' : ''} onClick={() => setCat('')}>همه ({faNum(images.length)})</button>
          {cats.map((c) => <button key={c} className={c === cat ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      )}
      {!images ? <div className="card skeleton" /> : images.length === 0 ? <div className="empty">هنوز تصویری در کتابخانه نیست.</div> : (
        <div className="lib-admin-grid">
          {shown.map((img) => (
            <div key={img.id} className={`card lib-tile ${img.hidden ? 'is-hidden' : ''}`}>
              <button className="lib-thumb" onClick={() => setEditing(img)} aria-label="ویرایش">
                <img src={cardImageURL(img, 'sm')} alt="" loading="lazy" style={{ objectPosition: `${img.focusX * 100}% ${img.focusY * 100}%` }} />
                {img.hidden && <span className="lib-flag">پنهان</span>}
              </button>
              <div className="lib-meta">
                <strong>{img.title || 'بی‌نام'}</strong>
                <span className="muted small">{img.category || NONE}{img.uses ? ` · ${faNum(img.uses)} واژه` : ''}</span>
                {img.tags.length > 0 && <span className="lib-tags">{img.tags.map((t) => <span key={t} className="chip">{t}</span>)}</span>}
              </div>
              <div className="lib-actions">
                <button className="btn btn-sm btn-ghost" onClick={() => move(img, -1)} aria-label="جلوتر" title="جلوتر">→</button>
                <button className="btn btn-sm btn-ghost" onClick={() => move(img, 1)} aria-label="عقب‌تر" title="عقب‌تر">←</button>
                <button className="btn btn-sm btn-ghost" onClick={() => patch(img, { hidden: !img.hidden })}>{img.hidden ? 'نمایش' : 'پنهان'}</button>
                <button className="btn btn-sm btn-ghost" onClick={() => setEditing(img)}>ویرایش</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && <Editor img={editing} cats={cats.filter((c) => c !== NONE)} onClose={() => setEditing(null)}
        onSave={async (b) => { await patch(editing, b); setEditing(null) }} onDelete={() => remove(editing)} />}
    </>
  )
}

function Uploader({ cats, onDone, onError }) {
  const fileRef = useRef(null)
  const [files, setFiles] = useState([])
  const [category, setCategory] = useState('')
  const [tags, setTags] = useState('')
  const [busy, setBusy] = useState(0)

  async function send(e) {
    e.preventDefault()
    onError('')
    let ok = 0, failed = 0
    for (let i = 0; i < files.length; i++) {
      setBusy(i + 1)
      try {
        await api.admin.uploadCardImage(files[i], { category, tags, title: files[i].name.replace(/\.[^.]+$/, '') })
        ok++
      } catch (er) {
        failed++
        onError(`${files[i].name}: ${er.message}`)
      }
    }
    setBusy(0)
    setFiles([])
    fileRef.current.value = ''
    onDone(ok, failed)
  }

  return (
    <form className="card lib-upload" onSubmit={send}>
      <h2 className="section-title">افزودن تصویر</h2>
      <p className="muted small">JPEG، PNG یا WebP، تا ۱۲ مگابایت، ضلع کوتاه دست‌کم ۶۰۰ پیکسل. اطلاعات پنهان فایل (مکان، دوربین) پاک می‌شود.</p>
      <div className="lib-file-row">
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => setFiles([...e.target.files])} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current.click()}>انتخاب تصویرها</button>
        <span className="muted small">{files.length ? files.map((f) => f.name).join('، ') : 'هنوز فایلی انتخاب نشده'}</span>
      </div>
      <div className="lib-upload-fields">
        <input className="input" list="lib-cats" placeholder="دسته" value={category} onChange={(e) => setCategory(e.target.value)} maxLength={40} />
        <input className="input" placeholder="برچسب‌ها، با ویرگول" value={tags} onChange={(e) => setTags(e.target.value)} />
      </div>
      <datalist id="lib-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      <div>
        <button className="btn btn-primary btn-sm" disabled={!files.length || busy > 0}>
          {busy ? `در حال فرستادن ${faNum(busy)} از ${faNum(files.length)}…` : files.length ? `فرستادن ${faNum(files.length)} تصویر` : 'فرستادن'}
        </button>
      </div>
    </form>
  )
}

function Editor({ img, cats, onClose, onSave, onDelete }) {
  const [f, setF] = useState({ title: img.title, category: img.category, tags: img.tags.join('، '), tone: img.tone, focusX: img.focusX, focusY: img.focusY, veil: img.veil, inset: img.inset })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const pos = `${f.focusX * 100}% ${f.focusY * 100}%`
  function pickFocus(e) {
    const r = e.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    setF({ ...f, focusX: Math.round(x * 100) / 100, focusY: Math.round(y * 100) / 100 })
  }
  function save(e) {
    e.preventDefault()
    onSave({ title: f.title, category: f.category, tags: f.tags.split(/[,،]/), tone: f.tone, focusX: f.focusX, focusY: f.focusY, veil: Number(f.veil), inset: Number(f.inset) })
  }
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet lib-editor" onClick={(e) => e.stopPropagation()} onSubmit={save} role="dialog" aria-modal="true" aria-label="ویرایش تصویر">
        <div className="sheet-head">
          <h2>ویرایش تصویر</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="بستن">✕</button>
        </div>
        <div className="lib-editor-body">
          <div>
            <div className="lib-focus" onClick={pickFocus} title="روی بخش مهم تصویر بزن">
              <img src={cardImageURL(img, 'md')} alt="" />
              <span className="lib-focus-dot" style={{ left: `${f.focusX * 100}%`, top: `${f.focusY * 100}%` }} />
            </div>
            <p className="muted small">روی بخش مهم تصویر بزن؛ در برش‌ها همان بخش دیده می‌شود. {faNum(img.width)}×{faNum(img.height)}</p>
            <div className="lib-frames">
              {FRAMES.map((fr) => (
                <figure key={fr.key}>
                  <div className={`lib-frame tone-${f.tone}`} style={{ aspectRatio: fr.ratio, '--veil': Math.min(1, f.veil * 2) }}>
                    <img src={cardImageURL(img, 'md')} alt="" style={{ objectPosition: pos }} />
                    <span style={{ insetInlineEnd: `${10 + f.inset * 100}%`, bottom: `${12 + f.inset * 100}%` }}>واژه</span>
                  </div>
                  <figcaption className="muted small">{fr.label}</figcaption>
                </figure>
              ))}
            </div>
          </div>
          <div className="admin-edit">
            <label className="field"><span>نام</span><input className="input" value={f.title} onChange={set('title')} maxLength={80} /></label>
            <label className="field"><span>دسته</span><input className="input" list="lib-cats-edit" value={f.category} onChange={set('category')} maxLength={40} /></label>
            <datalist id="lib-cats-edit">{cats.map((c) => <option key={c} value={c} />)}</datalist>
            <label className="field"><span>برچسب‌ها</span><input className="input" value={f.tags} onChange={set('tags')} placeholder="با ویرگول جدا کن" /></label>
            <div className="field">
              <span>رنگ متن روی تصویر</span>
              <div className="seg">
                <button type="button" className={f.tone === 'dark' ? 'on' : ''} onClick={() => setF({ ...f, tone: 'dark' })}>متن روشن</button>
                <button type="button" className={f.tone === 'light' ? 'on' : ''} onClick={() => setF({ ...f, tone: 'light' })}>متن تیره</button>
              </div>
            </div>
            <label className="field">
              <span>پرده روی تصویر: {faNum(Math.round(f.veil * 100))}٪</span>
              <input type="range" min="0" max="1" step="0.05" value={f.veil} onChange={(e) => setF({ ...f, veil: Number(e.target.value) })} />
              <span className="muted small">برای طرح‌های شلوغ بیشتر، برای قاب‌هایی که وسطشان خالی است کمتر.</span>
            </label>
            <label className="field">
              <span>فاصلهٔ نوشته از لبه: {faNum(Math.round(f.inset * 100))}٪</span>
              <input type="range" min="0" max="0.25" step="0.01" value={f.inset} onChange={(e) => setF({ ...f, inset: Number(e.target.value) })} />
              <span className="muted small">برای قاب‌ها: نوشته داخل قاب می‌ماند.</span>
            </label>
            <div className="admin-row-actions">
              <button className="btn btn-primary btn-sm">ذخیره</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>انصراف</button>
              <button type="button" className="btn btn-ghost btn-sm danger" onClick={onDelete}>حذف</button>
            </div>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  )
}
