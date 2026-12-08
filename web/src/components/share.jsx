import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { faNum } from '../api'

// Shareable image cards, drawn on a <canvas> in the browser so Persian text is
// shaped correctly with the same Vazirmatn font as the site.

// Card backgrounds: flat colours and a few quiet geometric patterns, all drawn
// on the canvas (no photos). `dark` decides the text colours.
const RED = '#B8432A'
const PAPER = '#F2EDE3'
const INK = '#1C1A16'

function fill(ctx, w, h, c) { ctx.fillStyle = c; ctx.fillRect(0, 0, w, h) }

export const BACKGROUNDS = [
  { key: 'paper', label: 'کاغذی', dark: false, draw: (ctx, w, h) => fill(ctx, w, h, PAPER) },
  { key: 'ink', label: 'مشکی', dark: true, draw: (ctx, w, h) => fill(ctx, w, h, INK) },
  { key: 'red', label: 'قرمز', dark: true, tile: true, draw: (ctx, w, h) => fill(ctx, w, h, RED) },
  {
    key: 'arcs', label: 'کمان‌ها', dark: false,
    draw: (ctx, w, h) => {
      fill(ctx, w, h, PAPER)
      const r0 = Math.max(w, h)
      ctx.strokeStyle = RED
      ctx.lineWidth = Math.max(3, w / 300)
      for (let i = 1; i <= 14; i++) {
        ctx.globalAlpha = 0.5 - i * 0.025
        ctx.beginPath(); ctx.arc(0, 0, (r0 * i) / 22, 0, Math.PI / 2); ctx.stroke()
      }
      ctx.globalAlpha = 1
    },
  },
  {
    key: 'blocks', label: 'هندسی', dark: true,
    draw: (ctx, w, h) => {
      fill(ctx, w, h, INK)
      const u = Math.min(w, h) / 6
      ctx.fillStyle = RED
      ctx.beginPath(); ctx.arc(u * 1.5, u * 2.5, u * 1.1, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#2e2a24'
      ctx.fillRect(u * 2.6, u * 1.3, u * 1.2, u * 2.3)
      ctx.fillStyle = 'rgba(184,67,42,0.35)'
      ctx.fillRect(0, u * 3.6, u * 2.6, u * 0.4)
    },
  },
  {
    key: 'grid', label: 'شطرنجی', dark: false,
    draw: (ctx, w, h) => {
      fill(ctx, w, h, PAPER)
      const step = Math.round(Math.min(w, h) / 18)
      ctx.fillStyle = 'rgba(184,67,42,0.35)'
      for (let y = step; y < h; y += step) for (let x = step; x < w; x += step) {
        ctx.beginPath(); ctx.arc(x, y, Math.max(2, step / 18), 0, Math.PI * 2); ctx.fill()
      }
    },
  },
]

export function bgThumb(bg) {
  const c = document.createElement('canvas')
  c.width = 144; c.height = 144
  bg.draw(c.getContext('2d'), 144, 144)
  return c.toDataURL()
}

const FORMATS = [
  { key: 'post', w: 1080, h: 1350, label: 'پست' },
  { key: 'story', w: 1080, h: 1920, label: 'استوری' },
  { key: 'wide', w: 1600, h: 900, label: 'توییتر' },
]

const FONT = '"Vazirmatn Variable", Vazirmatn, sans-serif'


function fitFont(ctx, text, weight, max, maxWidth) {
  let size = max
  do {
    ctx.font = `${weight} ${size}px ${FONT}`
    if (ctx.measureText(text).width <= maxWidth) break
    size -= 4
  } while (size > 24)
  return size
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function drawMark(ctx, x, y, s, bgColor, fgColor) {
  ctx.fillStyle = bgColor
  roundRect(ctx, x, y, s, s, s * 0.12)
  ctx.fill()
  ctx.fillStyle = fgColor
  ctx.font = `900 ${Math.round(s * 0.62)}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.fillText('ق', x + s / 2, y + s * 0.7)
  ctx.textAlign = 'right'
}

export async function renderCard(canvas, { word, format, bg, origin }) {
  const { w, h } = format
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  await Promise.all([
    document.fonts.load(`900 80px ${FONT}`, word.term),
    document.fonts.load(`500 40px ${FONT}`, 'به‌جای'),
  ])
  const dark = bg.dark
  const paper = !dark
  const fg = dark ? '#fff' : INK
  const soft = (a) => (dark ? `rgba(255,255,255,${a})` : `rgba(20,20,20,${a})`)
  bg.draw(ctx, w, h)

  const wide = format.key === 'wide'
  const pad = wide ? 80 : 88
  const right = w - pad
  const contentW = w - pad * 2
  ctx.direction = 'rtl'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'

  // Brand
  const logo = wide ? 56 : 64
  drawMark(ctx, right - logo, pad - 6, logo, bg.dark ? PAPER : INK, bg.dark ? (bg.tile ? RED : INK) : PAPER)
  ctx.fillStyle = fg
  ctx.font = `800 ${wide ? 34 : 38}px ${FONT}`
  ctx.fillText('قند پارسی', right - logo - 16, pad + logo * 0.62)

  ctx.fillStyle = fg
  ctx.fillRect(pad, pad + logo + 18, contentW, 3)

  const sugg = (word.suggestions || []).slice(0, 3)
  const total = sugg.reduce((n, s) => n + Math.max(0, s.score), 0)
  const top = sugg[0] || (word.top ? { text: word.top.text } : null)

  // Layout from the bottom up.
  const footerY = h - pad
  ctx.font = `500 ${wide ? 28 : 32}px ${FONT}`
  ctx.fillStyle = soft(0.72)
  ctx.fillText('قند پارسی · رأی بده', right, footerY)
  ctx.textAlign = 'left'
  ctx.direction = 'ltr'
  ctx.fillText(`${origin.replace(/^https?:\/\//, '')}/w/${word.id}`, pad, footerY)
  ctx.direction = 'rtl'
  ctx.textAlign = 'right'

  let y = footerY - (wide ? 70 : 100)

  // Runner-up suggestions as pills with vote share.
  const rest = wide ? [] : sugg.slice(1)
  for (let i = rest.length - 1; i >= 0; i--) {
    const s = rest[i]
    const rowH = 88
    roundRect(ctx, pad, y - rowH, contentW, rowH, 8)
    ctx.fillStyle = paper ? 'rgba(20,20,20,0.06)' : 'rgba(255,255,255,0.12)'
    ctx.fill()
    ctx.fillStyle = fg
    ctx.font = `700 40px ${FONT}`
    ctx.fillText(s.text, right - 32, y - 28)
    ctx.textAlign = 'left'
    ctx.font = `600 32px ${FONT}`
    ctx.fillStyle = soft(0.75)
    ctx.fillText(total ? `٪${faNum(Math.round((Math.max(0, s.score) / total) * 100))}` : `${faNum(s.score)} رأی`, pad + 32, y - 30)
    ctx.textAlign = 'right'
    y -= rowH + 18
  }
  if (rest.length) {
    ctx.font = `500 30px ${FONT}`
    ctx.fillStyle = soft(0.7)
    ctx.fillText('پیشنهادهای دیگر', right, y - 4)
    y -= 120
  }

  // The leading alternative, highlighted like a marker stroke.
  if (top) {
    const size = fitFont(ctx, top.text, 900, wide ? 150 : 170, contentW)
    const tw = ctx.measureText(top.text).width
    ctx.fillStyle = bg.tile ? 'rgba(28,26,22,0.35)' : dark ? 'rgba(184,67,42,0.95)' : 'rgba(184,67,42,0.22)'
    roundRect(ctx, right - tw - 20, y - size * 0.34, tw + 40, size * 0.34, 6)
    ctx.fill()
    ctx.fillStyle = fg
    ctx.fillText(top.text, right, y)
    y -= size * 1.05
    ctx.font = `600 ${wide ? 34 : 40}px ${FONT}`
    ctx.fillStyle = soft(0.85)
    ctx.fillText(top.score > 0 ? 'بگوییم (پیشنهاد پیشتاز):' : 'بگوییم:', right, y)
    y -= wide ? 70 : 90
  }

  // The loanword, struck through.
  const termSize = fitFont(ctx, word.term, 800, wide ? 92 : 110, contentW - 140)
  ctx.fillStyle = soft(0.78)
  ctx.fillText(word.term, right, y)
  const termW = ctx.measureText(word.term).width
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.7)' : 'rgba(28,26,22,0.6)'
  ctx.lineWidth = Math.max(6, termSize / 14)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(right + 6, y - termSize * 0.33)
  ctx.lineTo(right - termW - 6, y - termSize * 0.33)
  ctx.stroke()
  ctx.font = `600 ${wide ? 34 : 40}px ${FONT}`
  ctx.fillStyle = soft(0.85)
  ctx.fillText('به‌جای', right, y - termSize * 1.05)

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

export function ShareSheet({ word, onClose }) {
  const canvasRef = useRef(null)
  const [format, setFormat] = useState(FORMATS[0])
  const [bg, setBg] = useState(BACKGROUNDS[0])
  const thumbs = useMemo(() => Object.fromEntries(BACKGROUNDS.map((b) => [b.key, bgThumb(b)])), [])
  const [blob, setBlob] = useState(null)
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const origin = window.location.origin
  const link = `${origin}/w/${word.id}`
  const top = word.suggestions?.[0]?.text || word.top?.text
  const text = top ? `به‌جای «${word.term}» بگوییم «${top}»؟ پیشنهاد و رأی در قند پارسی:` : `به‌جای «${word.term}» چه بگوییم؟ پیشنهاد و رأی در قند پارسی:`
  const fileName = `ghande-parsi-${word.id}-${format.key}.png`
  const canShareFiles = useMemo(() => {
    try { return !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] }) } catch { return false }
  }, [])

  useEffect(() => {
    let alive = true
    setBlob(null)
    renderCard(canvasRef.current, { word, format, bg, origin }).then((b) => {
      if (!alive || !b) return
      setBlob(b)
      setUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(b) })
    })
    return () => { alive = false }
  }, [word, format, bg])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])

  async function shareImage() {
    const file = new File([blob], fileName, { type: 'image/png' })
    try { await navigator.share({ files: [file], text: `${text} ${link}` }) } catch { /* cancelled */ }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch { /* ignore */ }
  }

  const enc = encodeURIComponent
  const intents = [
    { label: 'ایکس (توییتر)', href: `https://x.com/intent/post?text=${enc(text)}&url=${enc(link)}` },
    { label: 'تلگرام', href: `https://t.me/share/url?url=${enc(link)}&text=${enc(text)}` },
    { label: 'واتس‌اپ', href: `https://wa.me/?text=${enc(`${text} ${link}`)}` },
  ]

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="هم‌رسانی واژه" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden />
        <div className="sheet-head">
          <h2>کارت «{word.term}»</h2>
          <button className="icon-btn" onClick={onClose} aria-label="بستن">✕</button>
        </div>

        <div className="sheet-body">
          <div className={`card-preview fmt-${format.key}`}>
            <canvas ref={canvasRef} hidden />
            {url ? <img src={url} alt={`کارت هم‌رسانی برای ${word.term}`} /> : <div className="skeleton" />}
          </div>

          <div className="sheet-controls">
            <div className="control">
              <span className="control-label">اندازه</span>
              <div className="seg">
                {FORMATS.map((f) => (
                  <button key={f.key} className={f.key === format.key ? 'on' : ''} onClick={() => setFormat(f)}>{f.label}</button>
                ))}
              </div>
            </div>
            <div className="control">
              <span className="control-label">پس‌زمینه</span>
              <div className="bg-picks">
                {BACKGROUNDS.map((b) => (
                  <button key={b.key} className={`bg-pick ${b.key === bg.key ? 'on' : ''}`} onClick={() => setBg(b)} title={b.label} aria-label={b.label}>
                    <img src={thumbs[b.key]} alt="" />
                  </button>
                ))}
              </div>
            </div>

            <div className="share-actions">
              {canShareFiles && (
                <button className="btn btn-primary" disabled={!blob} onClick={shareImage}>فرستادن تصویر…</button>
              )}
              <a className={`btn ${canShareFiles ? 'btn-ghost' : 'btn-primary'}`} href={url || undefined} download={fileName} aria-disabled={!url}>
                ذخیره‌ی تصویر
              </a>
              <button className="btn btn-ghost" onClick={copyLink}>{copied ? 'پیوند برداشته شد ✓' : 'رونوشت پیوند'}</button>
            </div>
            <div className="intents">
              {intents.map((i) => (
                <a key={i.label} href={i.href} target="_blank" rel="noopener noreferrer">{i.label}</a>
              ))}
            </div>
            <p className="muted small">برای اینستاگرام: تصویر رو ذخیره کن و توی پست یا استوری بذار.</p>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
