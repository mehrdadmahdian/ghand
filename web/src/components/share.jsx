import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, can, cardImageURL, faNum } from '../api'
import { useAuth } from '../auth'

// Shareable image cards, drawn on a <canvas> in the browser so Persian text is
// shaped correctly with the same Vazirmatn font as the site.

// Share-card look = a colour + a pattern. Both are drawn on the canvas (no
// photos). The word's owner picks them; the keys match the server's lists in
// backend/internal/server/staff.go.
const RED = '#B8432A'
const PAPER = '#F2EDE3'
const INK = '#1C1A16'

const ink = (a) => `rgba(28,26,22,${a})`
const paper = (a) => `rgba(242,237,227,${a})`
const red = (a) => `rgba(184,67,42,${a})`
const lightRed = (a) => `rgba(226,128,96,${a})`

// `dark` picks light text; `tile` marks a coloured ground where the red accent
// would vanish. line() draws in the ink of the ground, acc() in its accent.
export const COLORS = [
  { key: 'paper', label: 'کاغذی', bg: PAPER, dark: false, line: ink, acc: red },
  { key: 'kahgel', label: 'کاهگلی', bg: '#CDB894', dark: false, line: ink, acc: red },
  { key: 'ink', label: 'مشکی', bg: INK, dark: true, line: paper, acc: red },
  { key: 'red', label: 'اجری', bg: RED, dark: true, tile: true, line: paper, acc: ink },
  { key: 'lapis', label: 'لاجوردی', bg: '#203048', dark: true, line: paper, acc: lightRed },
  { key: 'olive', label: 'زیتونی', bg: '#4A5436', dark: true, line: paper, acc: lightRed },
  { key: 'white', label: 'سفید', bg: '#FFFFFF', dark: false, line: ink, acc: red },
  { key: 'stone', label: 'سنگی', bg: '#D8D6D0', dark: false, line: ink, acc: red },
  { key: 'saffron', label: 'زعفرانی', bg: '#E3A72F', dark: false, tile: true, line: ink, acc: ink },
  { key: 'gold', label: 'طلایی', bg: '#E2C46B', dark: false, line: ink, acc: red },
  { key: 'pistachio', label: 'پسته‌ای', bg: '#BFD48A', dark: false, line: ink, acc: red },
  { key: 'sky', label: 'آسمانی', bg: '#A9CBE3', dark: false, line: ink, acc: red },
  { key: 'rose', label: 'گلی', bg: '#E9BDB5', dark: false, line: ink, acc: red },
  { key: 'orange', label: 'نارنجی', bg: '#D0612A', dark: true, tile: true, line: paper, acc: ink },
  { key: 'pomegranate', label: 'اناری', bg: '#8C1F2E', dark: true, line: paper, acc: lightRed },
  { key: 'cobalt', label: 'لاجورد روشن', bg: '#1F4AA8', dark: true, line: paper, acc: lightRed },
  { key: 'turquoise', label: 'فیروزه‌ای', bg: '#1E7F7A', dark: true, line: paper, acc: lightRed },
  { key: 'forest', label: 'جنگلی', bg: '#0F3D1F', dark: true, line: paper, acc: lightRed },
  { key: 'walnut', label: 'گردویی', bg: '#5A3A22', dark: true, line: paper, acc: lightRed },
]

export const PATTERNS = [
  { key: 'none', label: 'ساده', draw: () => {} },
  {
    key: 'arcs', label: 'کمان‌ها',
    draw: (ctx, w, h, t) => {
      const r0 = Math.max(w, h)
      ctx.strokeStyle = t.acc(1)
      ctx.lineWidth = Math.max(3, w / 300)
      for (let i = 1; i <= 14; i++) {
        ctx.globalAlpha = 0.5 - i * 0.025
        ctx.beginPath(); ctx.arc(0, 0, (r0 * i) / 22, 0, Math.PI / 2); ctx.stroke()
      }
      ctx.globalAlpha = 1
    },
  },
  {
    key: 'blocks', label: 'هندسی',
    draw: (ctx, w, h, t) => {
      const u = Math.min(w, h) / 6
      ctx.fillStyle = t.acc(1)
      ctx.beginPath(); ctx.arc(u * 1.5, u * 2.5, u * 1.1, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = t.line(0.08)
      ctx.fillRect(u * 2.6, u * 1.3, u * 1.2, u * 2.3)
      ctx.fillStyle = t.acc(0.35)
      ctx.fillRect(0, u * 3.6, u * 2.6, u * 0.4)
    },
  },
  {
    key: 'grid', label: 'شطرنجی',
    draw: (ctx, w, h, t) => {
      const step = Math.round(Math.min(w, h) / 18)
      ctx.fillStyle = t.acc(0.35)
      for (let y = step; y < h; y += step) for (let x = step; x < w; x += step) {
        ctx.beginPath(); ctx.arc(x, y, Math.max(2, step / 18), 0, Math.PI * 2); ctx.fill()
      }
    },
  },

  // ── Iranian motifs, drawn as quiet line art in the card's own colours ──
  {
    key: 'girih', label: 'گره',
    draw: (ctx, w, h, t) => {
      const c = Math.min(w, h) / 6
      const star = (x, y, r) => {
        // Eight-pointed star (khatam): two squares, one turned 45°.
        for (const rot of [0, Math.PI / 4]) {
          ctx.beginPath()
          for (let i = 0; i < 4; i++) {
            const a = rot + (i * Math.PI) / 2 + Math.PI / 4
            const px = x + r * Math.cos(a), py = y + r * Math.sin(a)
            i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)
          }
          ctx.closePath()
          ctx.stroke()
        }
      }
      ctx.lineWidth = Math.max(1, w / 400)
      for (let y = 0, row = 0; y <= h + c; y += c, row++) {
        for (let x = (row % 2) * (c / 2); x <= w + c; x += c) {
          ctx.strokeStyle = t.line(0.2)
          star(x, y, c * 0.42)
          ctx.strokeStyle = t.acc(0.35)
          ctx.beginPath(); ctx.arc(x, y, c * 0.12, 0, Math.PI * 2); ctx.stroke()
        }
      }
    },
  },
  {
    key: 'arches', label: 'طاق‌ها',
    draw: (ctx, w, h, t) => {
      // An arcade of pointed (Persian) arches along the top.
      const n = 5, aw = w / n, ah = Math.min(h * 0.42, aw * 1.9)
      const arch = (x, y, wd, ht) => {
        const r = wd * 0.62
        ctx.beginPath()
        ctx.moveTo(x, y + ht)
        ctx.lineTo(x, y + ht * 0.45)
        ctx.arc(x + r, y + ht * 0.45, r, Math.PI, Math.PI + Math.acos((r - wd / 2) / r) * 1.0)
        ctx.lineTo(x + wd / 2, y)
        ctx.moveTo(x + wd, y + ht)
        ctx.lineTo(x + wd, y + ht * 0.45)
        ctx.arc(x + wd - r, y + ht * 0.45, r, 0, -Math.acos((r - wd / 2) / r), true)
        ctx.lineTo(x + wd / 2, y)
        ctx.stroke()
      }
      ctx.lineWidth = Math.max(1.5, w / 360)
      for (let i = 0; i < n; i++) {
        const x = i * aw + aw * 0.12, wd = aw * 0.76
        ctx.strokeStyle = i === 2 ? t.acc(0.9) : t.line(0.22)
        arch(x, h * 0.06, wd, ah)
        ctx.strokeStyle = t.line(0.1)
        arch(x + wd * 0.14, h * 0.06 + ah * 0.16, wd * 0.72, ah * 0.84)
      }
      ctx.fillStyle = t.line(0.08)
      ctx.fillRect(0, h * 0.06 + ah, w, Math.max(2, h / 300))
    },
  },
  {
    key: 'columns', label: 'تخت جمشید',
    draw: (ctx, w, h, t) => {
      // A row of columns with paired-animal capitals, reduced to blocks.
      const n = 6, gap = w / n, top = h * 0.07, colH = h * 0.36
      for (let i = 0; i < n; i++) {
        const x = gap * (i + 0.5), cw = gap * 0.14
        const broken = i === 1 || i === 4
        const ht = broken ? colH * 0.55 : colH
        ctx.fillStyle = t.line(0.1)
        ctx.fillRect(x - cw / 2, top + colH - ht, cw, ht)
        for (let f = 1; f < 4; f++) {
          ctx.fillStyle = t.line(0.06)
          ctx.fillRect(x - cw / 2 + (cw * f) / 4 - 1, top + colH - ht, 2, ht)
        }
        if (!broken) {
          ctx.fillStyle = i === 2 ? t.acc(0.75) : t.line(0.16)
          const capW = gap * 0.5, capH = gap * 0.12
          ctx.fillRect(x - capW / 2, top, capW, capH)
          ctx.beginPath(); ctx.arc(x - capW / 2, top + capH / 2, capH / 2, 0, Math.PI * 2); ctx.fill()
          ctx.beginPath(); ctx.arc(x + capW / 2, top + capH / 2, capH / 2, 0, Math.PI * 2); ctx.fill()
        }
        ctx.fillStyle = t.line(0.14)
        ctx.fillRect(x - cw, top + colH, cw * 2, Math.max(3, h / 200))
      }
      ctx.fillStyle = t.line(0.12)
      ctx.fillRect(0, top + colH + Math.max(3, h / 200), w, Math.max(2, h / 400))
    },
  },
  {
    key: 'garden', label: 'باغ ایرانی',
    draw: (ctx, w, h, t) => {
      // Chahar-bagh plan: four beds, crossing water channels, a central pool.
      const s = Math.min(w, h) * 0.8, x0 = (w - s) / 2, y0 = (h - s) / 2
      ctx.lineWidth = Math.max(1.5, w / 360)
      ctx.strokeStyle = t.line(0.14)
      ctx.strokeRect(x0, y0, s, s)
      ctx.strokeRect(x0 + s * 0.04, y0 + s * 0.04, s * 0.92, s * 0.92)
      ctx.fillStyle = t.acc(0.12)
      ctx.fillRect(x0 + s * 0.47, y0 + s * 0.04, s * 0.06, s * 0.92)
      ctx.fillRect(x0 + s * 0.04, y0 + s * 0.47, s * 0.92, s * 0.06)
      ctx.fillStyle = t.line(0.07)
      for (let gx = 0; gx < 8; gx++) for (let gy = 0; gy < 8; gy++) {
        if (gx === 3 || gx === 4 || gy === 3 || gy === 4) continue
        ctx.beginPath(); ctx.arc(x0 + s * (0.1 + gx * 0.114), y0 + s * (0.1 + gy * 0.114), s * 0.022, 0, Math.PI * 2); ctx.fill()
      }
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8
        const px = w / 2 + s * 0.09 * Math.cos(a), py = h / 2 + s * 0.09 * Math.sin(a)
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)
      }
      ctx.closePath()
      ctx.fillStyle = t.bg; ctx.fill()
      ctx.strokeStyle = t.acc(0.6); ctx.stroke()
    },
  },
  {
    key: 'shamseh', label: 'شمسه',
    draw: (ctx, w, h, t) => {
      // Sunburst medallion (shamseh) rising from the top edge.
      const cx = w / 2, cy = h * 0.12, R = Math.min(w, h) * 0.46
      ctx.lineWidth = Math.max(1.5, w / 360)
      ctx.strokeStyle = t.line(0.28)
      const petals = 24
      ctx.beginPath()
      for (let i = 0; i <= petals * 2; i++) {
        const a = (i * Math.PI) / petals
        const r = i % 2 ? R : R * 0.78
        const px = cx + r * Math.cos(a), py = cy + r * Math.sin(a)
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)
      }
      ctx.stroke()
      for (const k of [0.62, 0.44, 0.26]) {
        ctx.beginPath(); ctx.arc(cx, cy, R * k, 0, Math.PI * 2); ctx.stroke()
      }
      ctx.strokeStyle = t.line(0.14)
      for (let i = 0; i < petals; i++) {
        const a = (i * Math.PI * 2) / petals
        ctx.beginPath(); ctx.moveTo(cx + R * 0.26 * Math.cos(a), cy + R * 0.26 * Math.sin(a))
        ctx.lineTo(cx + R * 0.62 * Math.cos(a), cy + R * 0.62 * Math.sin(a)); ctx.stroke()
      }
    },
  },
  {
    key: 'mehrab', label: 'محراب',
    draw: (ctx, w, h, t) => {
      // A tall pointed arch framing the whole card, with an inner keyline.
      const frame = (m, color) => {
        const x = m, wd = w - 2 * m, top = m, r = wd * 0.62, spring = top + wd * 0.75
        const t = Math.acos((r - wd / 2) / r)
        ctx.strokeStyle = color
        ctx.beginPath()
        ctx.moveTo(x, h - m)
        ctx.lineTo(x, spring)
        ctx.arc(x + r, spring, r, Math.PI, Math.PI + t)
        ctx.moveTo(x + wd, h - m)
        ctx.lineTo(x + wd, spring)
        ctx.arc(x + wd - r, spring, r, 0, -t, true)
        ctx.stroke()
      }
      const u = Math.min(w, h)
      ctx.lineWidth = Math.max(1.5, u / 300)
      frame(u * 0.04, t.line(0.22))
      frame(u * 0.065, t.acc(0.8))
      ctx.lineWidth = Math.max(1, u / 600)
      frame(u * 0.085, t.line(0.1))
    },
  },
  {
    key: 'azadi', label: 'آزادی',
    draw: (ctx, w, h, t) => {
      // A tower with a pointed arch, reduced to a few lines.
      const u = Math.min(w, h), bw = u * 0.66, bh = u * 0.5
      const cx = w * 0.3, base = h * 0.08 + bh
      ctx.lineWidth = Math.max(1.5, u / 320)
      ctx.strokeStyle = t.line(0.16)
      ctx.beginPath()
      ctx.moveTo(cx - bw / 2, base)
      ctx.quadraticCurveTo(cx - bw * 0.2, base - bh * 0.45, cx - bw * 0.16, base - bh)
      ctx.lineTo(cx + bw * 0.16, base - bh)
      ctx.quadraticCurveTo(cx + bw * 0.2, base - bh * 0.45, cx + bw / 2, base)
      ctx.strokeRect(cx - bw * 0.2, base - bh * 1.12, bw * 0.4, bh * 0.12)
      ctx.stroke()
      ctx.strokeStyle = t.acc(0.65)
      ctx.beginPath()
      ctx.moveTo(cx - bw * 0.3, base)
      ctx.quadraticCurveTo(cx - bw * 0.1, base - bh * 0.3, cx, base - bh * 0.55)
      ctx.quadraticCurveTo(cx + bw * 0.1, base - bh * 0.3, cx + bw * 0.3, base)
      ctx.stroke()
      ctx.strokeStyle = t.line(0.1)
      for (let i = 1; i <= 3; i++) {
        const y = base - bh * (0.66 + i * 0.08)
        ctx.beginPath(); ctx.moveTo(cx - bw * 0.15, y); ctx.lineTo(cx + bw * 0.15, y); ctx.stroke()
      }
      ctx.fillStyle = t.line(0.12)
      ctx.fillRect(0, base, w, Math.max(2, u / 400))
    },
  },
]

export const colorOf = (key) => COLORS.find((c) => c.key === key) || (/^#[0-9a-f]{6}$/i.test(key || '') ? customColor(key) : COLORS[0])
export const patternOf = (key) => PATTERNS.find((p) => p.key === key) || PATTERNS[0]

// customColor builds a theme from any colour the person picks.
export function customColor(hex) {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 150
  return { key: hex.toLowerCase(), custom: true, label: 'رنگ دلخواه', bg: hex, dark, line: dark ? paper : ink, acc: dark ? lightRed : red }
}

// A person's own photo as the ground: covered, then darkened so text reads.
export const PHOTO_THEME = { key: 'photo', label: 'عکس خودت', bg: INK, dark: true, line: paper, acc: lightRed }

// A library picture: its tone ("dark" = light text) decides the text colour
// and the scrim laid over it.
export function imageTheme(img) {
  const dark = img.tone !== 'light'
  const k = (img.veil ?? 0.5) * 2 // 0.5 is the standard strength
  const v = (a) => Math.min(0.92, a * k)
  return { key: 'image', label: img.title || 'تصویر', bg: dark ? INK : PAPER, dark, line: dark ? paper : ink, acc: dark ? lightRed : red,
    scrim: dark ? [v(0.38), v(0.72)] : [v(0.4), v(0.66)], scrimColor: dark ? '18,16,13' : '250,248,243', focusX: img.focusX, focusY: img.focusY, inset: img.inset || 0 }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// A word whose look was never set (no colour saved, no picture) opens with a
// library picture, picked by word id so it stays the same. Saving any colour,
// plain paper included, turns this off. The link-preview card on the server
// uses the same rule (hasDefaultLook in ogcard.go).
export function defaultCardImage(word, list) {
  return !word.cardImage && !word.cardColor && list.length ? list[word.id % list.length] : null
}

// drawBackground paints a colour (or photo) and a pattern. A photo is scaled
// to cover the card, kept centred on the theme's focus point, then a scrim
// goes over it, stronger at the bottom where the words are.
export function drawBackground(ctx, w, h, color, pattern, photo) {
  ctx.fillStyle = color.bg
  ctx.fillRect(0, 0, w, h)
  if (photo) {
    const s = Math.max(w / photo.width, h / photo.height)
    const pw = photo.width * s, ph = photo.height * s
    const fx = color.focusX ?? 0.5, fy = color.focusY ?? 0.5
    ctx.drawImage(photo, clamp(w / 2 - fx * pw, w - pw, 0), clamp(h / 2 - fy * ph, h - ph, 0), pw, ph)
    const [a0, a1] = color.scrim || [0.45, 0.78]
    const rgb = color.scrimColor || '18,16,13'
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, `rgba(${rgb},${a0})`)
    g.addColorStop(1, `rgba(${rgb},${a1})`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }
  ctx.save()
  pattern.draw(ctx, w, h, color)
  ctx.restore()
}

// Library of share-card pictures, fetched once per page load.
let libraryPromise = null
export function loadLibrary(fresh = false) {
  if (!libraryPromise || fresh) libraryPromise = api.cardImages().then((d) => d.images).catch(() => { libraryPromise = null; return [] })
  return libraryPromise
}

const imageCache = new Map()
export function loadImage(src) {
  if (!imageCache.has(src)) {
    imageCache.set(src, new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => { imageCache.delete(src); reject(new Error('image')) }
      img.src = src
    }))
  }
  return imageCache.get(src)
}

// LibraryPicker: the picture library grouped by category, as thumbnails.
export function LibraryPicker({ images, value, onPick }) {
  const cats = useMemo(() => [...new Set(images.map((i) => i.category || 'بی‌دسته'))], [images])
  const [cat, setCat] = useState('')
  const current = cat && cats.includes(cat) ? cat : ''
  const shown = current ? images.filter((i) => (i.category || 'بی‌دسته') === current) : images
  if (!images.length) return null
  return (
    <div className="control">
      <span className="control-label">تصویر</span>
      {cats.length > 1 && (
        <div className="lib-cats" role="tablist">
          <button type="button" className={!current ? 'on' : ''} onClick={() => setCat('')}>همه</button>
          {cats.map((c) => <button type="button" key={c} className={c === current ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      )}
      <div className="lib-picks">
        {shown.map((i) => (
          <button type="button" key={i.id} className={`bg-pick lib-pick ${value?.id === i.id ? 'on' : ''}`} onClick={() => onPick(value?.id === i.id ? null : i)}
            title={i.title} aria-label={i.title || 'تصویر'} aria-pressed={value?.id === i.id}>
            <img src={cardImageURL(i, 'sm')} alt="" loading="lazy" style={{ objectPosition: `${i.focusX * 100}% ${i.focusY * 100}%` }} />
          </button>
        ))}
      </div>
    </div>
  )
}

export function bgThumb(color, pattern) {
  const c = document.createElement('canvas')
  c.width = 144; c.height = 144
  drawBackground(c.getContext('2d'), 144, 144, color, pattern)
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

export async function renderCard(canvas, { word, format, color, pattern, photo, origin }) {
  const bg = color
  const { w, h } = format
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  await Promise.all([
    document.fonts.load(`900 80px ${FONT}`, word.term),
    document.fonts.load(`500 40px ${FONT}`, 'به‌جای'),
  ])
  const dark = bg.dark
  const light = !dark
  const fg = dark ? '#fff' : INK
  const soft = (a) => (dark ? `rgba(255,255,255,${a})` : `rgba(20,20,20,${a})`)
  drawBackground(ctx, w, h, color, pattern, photo)

  const wide = format.key === 'wide'
  const pad = (wide ? 80 : 88) + Math.round((bg.inset || 0) * Math.min(w, h))
  const right = w - pad
  const contentW = w - pad * 2
  ctx.direction = 'rtl'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'

  // Brand
  const logo = wide ? 56 : 64
  drawMark(ctx, right - logo, pad - 6, logo, bg.dark ? PAPER : INK, bg.dark ? bg.bg : PAPER)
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
  ctx.fillText('پیشنهاد بده، رأی بده', right, footerY)
  ctx.textAlign = 'left'
  ctx.direction = 'ltr'
  ctx.fillText(`${origin.replace(/^https?:\/\//, '')}/w/${word.id}`, pad, footerY)
  ctx.direction = 'rtl'
  ctx.textAlign = 'right'

  let y = footerY - (wide ? 70 : 100)

  // Runner-up suggestions as pills with vote share.
  const rest = wide || word.noNeed ? [] : sugg.slice(1)
  for (let i = rest.length - 1; i >= 0; i--) {
    const s = rest[i]
    const rowH = 88
    roundRect(ctx, pad, y - rowH, contentW, rowH, 8)
    ctx.fillStyle = light ? "rgba(20,20,20,0.06)" : "rgba(255,255,255,0.12)"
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

  // «نیازی به جایگزین نیست»: the loanword stays, so no «به‌جای» and no leader.
  if (word.noNeed) {
    fitFont(ctx, 'نیازی به جایگزین نیست', 700, wide ? 56 : 64, contentW)
    ctx.fillStyle = soft(0.9)
    ctx.fillText('نیازی به جایگزین نیست', right, y)
    y -= wide ? 100 : 120
  }

  // The leading alternative, highlighted like a marker stroke.
  if (top && !word.noNeed) {
    // A phrase that would get too small on one line goes on two.
    const maxSize = wide ? 92 : 104
    let lines = [top.text]
    let size = fitFont(ctx, top.text, 800, maxSize, contentW)
    const words = top.text.split(' ')
    if (size < maxSize * 0.6 && words.length > 1) {
      let best = 1, diff = Infinity
      for (let k = 1; k < words.length; k++) {
        const d = Math.abs(words.slice(0, k).join(' ').length - words.slice(k).join(' ').length)
        if (d < diff) { diff = d; best = k }
      }
      lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')]
      const longer = lines[0].length >= lines[1].length ? lines[0] : lines[1]
      size = fitFont(ctx, longer, 800, maxSize, contentW)
    }
    for (let li = lines.length - 1; li >= 0; li--) {
      ctx.font = `800 ${size}px ${FONT}`
      const tw = ctx.measureText(lines[li]).width
      ctx.fillStyle = bg.tile ? ink(0.35) : dark ? red(0.95) : red(0.22)
      roundRect(ctx, right - tw - 20, y - size * 0.34, tw + 40, size * 0.34, 6)
      ctx.fill()
      ctx.fillStyle = fg
      ctx.fillText(lines[li], right, y)
      y -= size * 1.15
    }
    y += size * 0.1
    ctx.font = `600 ${wide ? 34 : 40}px ${FONT}`
    ctx.fillStyle = soft(0.85)
    ctx.fillText(top.score > 0 ? 'بگوییم (پیشنهاد پیشتاز):' : 'بگوییم:', right, y)
    y -= wide ? 90 : 115
  }

  // The loanword: the biggest thing on the card, so it's clear what the card
  // is about; the suggestion above sits under it as the answer.
  const termSize = fitFont(ctx, word.term, 900, wide ? 140 : 170, contentW)
  ctx.fillStyle = fg
  ctx.fillText(word.term, right, y)
  if (!word.noNeed) {
    ctx.font = `600 ${wide ? 34 : 40}px ${FONT}`
    ctx.fillStyle = soft(0.85)
    ctx.fillText('به‌جای', right, y - termSize * 1.05)
  }

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

// StylePicker: colour swatches and pattern thumbnails. Used when a word is
// created and in the share sheet.
export function StylePicker({ color, pattern, onColor, onPattern, extra, dimmed = false, caption }) {
  const thumbs = useMemo(() => Object.fromEntries(PATTERNS.map((p) => [p.key, bgThumb(color, p)])), [color])
  return (
    <>
      <div className="control">
        <span className="control-label">رنگ</span>
        <div className="color-picks">
          {COLORS.map((c) => (
            <button type="button" key={c.key} className={`color-pick ${c.key === color.key && !dimmed ? 'on' : ''}`} style={{ background: c.bg }}
              onClick={() => onColor(c)} title={c.label} aria-label={c.label} aria-pressed={c.key === color.key} />
          ))}
          {extra}
        </div>
      </div>
      <div className="control">
        <span className="control-label">نقش</span>
        <div className="bg-picks">
          {PATTERNS.map((p) => (
            <button type="button" key={p.key} className={`bg-pick ${p.key === pattern.key ? 'on' : ''}`} onClick={() => onPattern(p)} title={p.label} aria-label={p.label} aria-pressed={p.key === pattern.key}>
              <img src={thumbs[p.key]} alt="" />
            </button>
          ))}
        </div>
        <span className="muted small">{caption || `${color.label} · ${pattern.label}`}</span>
      </div>
    </>
  )
}

const SHARE_WHAT = [
  { key: 'both', label: 'تصویر و پیوند' },
  { key: 'image', label: 'فقط تصویر' },
  { key: 'link', label: 'فقط پیوند' },
]

export function ShareSheet({ word: wordIn, pick, onClose, onStyleSaved }) {
  const { user } = useAuth()
  // A suggestion's author can make a card whose answer is their own suggestion.
  const word = pick
    ? { ...wordIn, suggestions: [pick, ...(wordIn.suggestions || []).filter((x) => x.id !== pick.id)] }
    : wordIn
  const canvasRef = useRef(null)
  const fileRef = useRef(null)
  const [format, setFormat] = useState(FORMATS[0])
  // The look the word's author saved is only the starting point: anyone can
  // change colour, pattern or use their own photo for their own copy.
  const [saved, setSaved] = useState({ color: word.cardColor || '', pattern: word.cardPattern || 'none' })
  const [color, setColor] = useState(colorOf(saved.color))
  const [pattern, setPattern] = useState(patternOf(saved.pattern))
  const [photo, setPhoto] = useState(null)
  const [library, setLibrary] = useState([])
  const [libImage, setLibImage] = useState(null) // { meta, img }
  const [savedImage, setSavedImage] = useState(word.cardImage || null)
  const [what, setWhat] = useState('both')
  const isOwner = !!user && !!word.author && word.author.username === user.username
  const canSave = isOwner || can(user, 'words.moderate')
  const isPreset = !photo
  const imageId = libImage?.meta.id || null
  // Compare looks: a picture, or colour + pattern. A word with no saved look
  // shows its default picture, so that counts as unchanged.
  const lookNow = imageId ? `img:${imageId}` : `${color.key}/${pattern.key}`
  const defaultImg = !saved.color && !savedImage ? defaultCardImage({ ...word, cardColor: '', cardImage: null }, library) : null
  const lookSaved = savedImage ? `img:${savedImage}` : saved.color ? `${saved.color}/${saved.pattern}` : defaultImg ? `img:${defaultImg.id}` : 'paper/none'
  const dirty = lookNow !== lookSaved
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [blob, setBlob] = useState(null)
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const origin = window.location.origin
  const link = `${origin}/w/${word.id}`
  const top = word.suggestions?.[0]?.text || word.top?.text
  const text = top ? `به‌جای «${word.term}» بگوییم «${top}»؟` : `به‌جای «${word.term}» چه بگوییم؟`
  const fileName = `ghande-parsi-${word.id}-${format.key}.png`
  const canShareFiles = useMemo(() => {
    try { return !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] }) } catch { return false }
  }, [])
  const canShare = typeof navigator.share === 'function'
  // Desktop browsers can't attach a file to a post through a link, but most can
  // put the image on the clipboard: copy it, open the composer, paste.
  const canCopyImage = typeof window.ClipboardItem === 'function' && !!navigator.clipboard?.write
  // Previews (the card under a link) need a public address; x.com and Telegram
  // can't fetch a page from localhost.
  const isLocal = /^(localhost|127\.|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/.test(window.location.hostname)
  const [imgCopied, setImgCopied] = useState('')

  useEffect(() => {
    let alive = true
    loadLibrary().then((list) => {
      if (!alive) return
      setLibrary(list)
      const start = list.find((i) => i.id === word.cardImage) || defaultCardImage(word, list)
      if (start) pickImage(start)
    })
    return () => { alive = false }
  }, [])

  function pickImage(meta) {
    if (!meta) { setLibImage(null); return }
    setPhoto(null)
    loadImage(cardImageURL(meta, 'lg')).then((img) => { setLibImage({ meta, img }); setPattern(patternOf('none')) }).catch(() => {})
  }

  useEffect(() => {
    let alive = true
    setBlob(null)
    const theme = photo ? PHOTO_THEME : libImage ? imageTheme(libImage.meta) : color
    renderCard(canvasRef.current, { word, format, color: theme, pattern, photo: photo || libImage?.img, origin }).then((b) => {
      if (!alive || !b) return
      setBlob(b)
      setUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(b) })
    })
    return () => { alive = false }
  }, [word, format, color, pattern, photo, libImage])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])

  function pickPhoto(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f || !f.type.startsWith('image/')) return
    const img = new Image()
    img.onload = () => { setPhoto(img); setLibImage(null); setPattern(patternOf('none')) }
    img.src = URL.createObjectURL(f) // stays on this device; nothing is uploaded
  }

  async function saveStyle() {
    setSaving(true)
    setSaveMsg('')
    try {
      await api.cardStyle(word.id, color.key, pattern.key, imageId)
      setSaved({ color: color.key, pattern: pattern.key })
      setSavedImage(imageId)
      onStyleSaved?.(color.key, pattern.key, imageId)
      setSaveMsg('طرح پیش‌فرض این واژه ذخیره شد.')
    } catch (e) {
      setSaveMsg(e.message)
    } finally {
      setSaving(false)
    }
  }

  async function share() {
    const data = {}
    if (what !== 'link' && canShareFiles && blob) data.files = [new File([blob], fileName, { type: 'image/png' })]
    if (what !== 'image') { data.text = text; data.url = link }
    try { await navigator.share(data) } catch { /* cancelled */ }
  }

  async function copyImage() {
    if (!blob) return false
    try {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })])
      return true
    } catch {
      return false
    }
  }

  // Image and link together on a site without a share sheet: put the image on
  // the clipboard first, then open the composer with the text and link.
  async function openWithImage(e, i) {
    if (what === 'link' || !canCopyImage) return
    e.preventDefault()
    const win = window.open('about:blank', '_blank', 'noopener=no')
    const ok = await copyImage()
    setImgCopied(ok ? i.label : '')
    if (win) win.location.href = i.href
    else window.open(i.href, '_blank', 'noopener')
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(what === 'link' ? link : `${text} ${link}`)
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
  const customPick = (
    <label className={`color-pick color-custom ${color.custom && !photo && !libImage ? 'on' : ''}`} title="رنگ دلخواه" style={color.custom ? { background: color.bg } : undefined}>
      <input type="color" value={color.custom ? color.bg : '#7a5c3e'} onChange={(e) => { setPhoto(null); setLibImage(null); setColor(customColor(e.target.value)) }} aria-label="رنگ دلخواه" />
    </label>
  )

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

            <LibraryPicker images={library} value={libImage?.meta} onPick={pickImage} />

            <StylePicker color={color} pattern={pattern} extra={customPick} dimmed={!!libImage || !!photo} caption={libImage ? `${libImage.meta.title || 'تصویر'} · ${pattern.label}` : photo ? `عکس خودت · ${pattern.label}` : undefined}
              onColor={(c) => { setPhoto(null); setLibImage(null); setColor(c) }} onPattern={setPattern} />

            <div className="control photo-row">
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
              <button className="btn btn-sm btn-ghost" onClick={() => fileRef.current.click()}>{photo ? 'عکس دیگر' : 'عکس خودت به‌جای رنگ'}</button>
              {photo && <button className="btn-link" onClick={() => setPhoto(null)}>برداشتن عکس</button>}
              <span className="muted small">عکس فقط روی دستگاه خودت می‌ماند.</span>
            </div>

            {canSave ? (
              <div className="style-save">
                <button className="btn btn-sm btn-ghost" disabled={!dirty || !isPreset || saving} onClick={saveStyle}>
                  ذخیره به‌عنوان طرح پیش‌فرض این واژه
                </button>
                {!isPreset && <span className="muted small">رنگ دلخواه و عکس خودت فقط برای همین تصویر است.</span>}
                {saveMsg && <span className="small">{saveMsg}</span>}
              </div>
            ) : (
              <p className="muted small">
                طرح پیش‌فرض را {word.author ? word.author.displayName : 'قند پارسی'} انتخاب کرده؛ برای تصویر خودت هر طور خواستی عوضش کن.
              </p>
            )}

            <div className="control">
              <span className="control-label">چه چیزی بفرستی</span>
              <div className="seg">
                {SHARE_WHAT.map((o) => (
                  <button key={o.key} className={o.key === what ? 'on' : ''} onClick={() => setWhat(o.key)}>{o.label}</button>
                ))}
              </div>
            </div>

            <div className="share-actions">
              {canShare && (what === 'link' || canShareFiles) && (
                <button className="btn btn-primary" disabled={what !== 'link' && !blob} onClick={share}>فرستادن…</button>
              )}
              {what !== 'link' && (
                <a className={`btn ${canShare ? 'btn-ghost' : 'btn-primary'}`} href={url || undefined} download={fileName} aria-disabled={!url}>
                  دانلود تصویر
                </a>
              )}
              {what !== 'link' && canCopyImage && (
                <button className="btn btn-ghost" disabled={!blob} onClick={async () => setImgCopied((await copyImage()) ? 'copy' : '')}>
                  {imgCopied === 'copy' ? 'تصویر کپی شد ✓' : 'کپی تصویر'}
                </button>
              )}
              {what !== 'image' && (
                <button className="btn btn-ghost" onClick={copyLink}>{copied ? 'برداشته شد ✓' : what === 'link' ? 'رونوشت پیوند' : 'رونوشت متن و پیوند'}</button>
              )}
            </div>
            {what !== 'link' && (
              <p className="muted small">اینستاگرام پیوند را در پست نمی‌پذیرد: تصویر را دانلود کن یا {canShareFiles ? 'با «فرستادن…» مستقیم به اینستاگرام بفرست' : 'روی گوشی با «فرستادن…» مستقیم بفرست'} و پیوند را در استوری (برچسب پیوند) یا بیو بگذار.</p>
            )}
            {what !== 'image' && (
              <>
                <div className="intents">
                  {intents.map((i) => (
                    <a key={i.label} href={i.href} target="_blank" rel="noopener noreferrer" onClick={(e) => openWithImage(e, i)}>{i.label}</a>
                  ))}
                </div>
                {imgCopied && imgCopied !== 'copy' && (
                  <p className="share-hint">تصویر کپی شد. در پنجره‌ی {imgCopied} که باز شد، ⌘V یا Ctrl+V بزن تا تصویر هم کنار متن و پیوند بنشیند.</p>
                )}
                {what === 'both' && canCopyImage && !imgCopied && (
                  <p className="muted small">با زدن هر کدام، تصویر کپی می‌شود و پنجره‌ی نوشتن با متن و پیوند باز می‌شود؛ فقط تصویر را آنجا بچسبان.</p>
                )}
                {isLocal ? (
                  <p className="share-hint">سایت الان روی {window.location.host} است و ایکس و تلگرام به آن دسترسی ندارند؛ پس زیر پیوند پیش‌نمایشی نمی‌آید و پیوند برای دیگران باز نمی‌شود. روی دامنه‌ی واقعی هر دو کار می‌کنند.</p>
                ) : (
                  <p className="muted small">پیوند در تلگرام، ایکس و واتس‌اپ با تصویر کارت این واژه نشان داده می‌شود.</p>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
