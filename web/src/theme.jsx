import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from './api'
import { useAuth } from './auth'

// The colour themes the site ships. Keys must match the backend's list.
export const THEMES = {
  blue: { label: 'لاجورد', swatch: ['#1f4aa8', '#e2b33c'], bar: '#ffffff' },
  green: { label: 'سبز پسته‌ای', swatch: ['#0f3d1f', '#b6f36a'], bar: '#ffffff' },
}
const FALLBACK = 'blue'
const CHOICE_KEY = 'theme' // a guest's own pick
const LAST_KEY = 'theme-last' // what was shown last, for the first paint (see index.html)

const read = (k) => { try { return localStorage.getItem(k) || '' } catch { return '' } }
const write = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k) } catch { /* private mode */ } }

function apply(theme) {
  document.documentElement.dataset.theme = theme
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', THEMES[theme].bar))
  write(LAST_KEY, theme)
}

const ThemeCtx = createContext(null)

export function ThemeProvider({ children }) {
  const { user, setUser } = useAuth()
  const [site, setSite] = useState(null) // the admin's default, once loaded
  const [guestChoice, setGuestChoice] = useState(read(CHOICE_KEY))

  useEffect(() => { api.site().then((d) => setSite(THEMES[d.theme] ? d.theme : FALLBACK)).catch(() => setSite(FALLBACK)) }, [])

  // Signed in: the account's pick wins. Guest: the pick saved in this browser.
  const choice = user ? (THEMES[user.theme] ? user.theme : '') : (THEMES[guestChoice] ? guestChoice : '')
  const last = read(LAST_KEY)
  const theme = choice || site || (THEMES[last] ? last : FALLBACK)

  useEffect(() => { if (user !== undefined) apply(theme) }, [theme, user])

  const setChoice = useCallback(async (t) => {
    if (user) {
      setUser({ ...user, theme: t })
      await api.setTheme(t)
    } else {
      write(CHOICE_KEY, t)
      setGuestChoice(t)
    }
  }, [user, setUser])

  const setSiteTheme = useCallback(async (t) => {
    await api.admin.siteTheme(t)
    setSite(t)
  }, [])

  return <ThemeCtx.Provider value={{ theme, choice, site: site || FALLBACK, setChoice, setSiteTheme }}>{children}</ThemeCtx.Provider>
}

export const useTheme = () => useContext(ThemeCtx)

function Swatch({ colors }) {
  return <span className={`theme-sw${colors ? '' : ' default'}`} aria-hidden>{colors?.map((c) => <i key={c} style={{ background: c }} />)}</span>
}

// Buttons to pick a theme. withDefault adds "follow the site default".
export function ThemePicker({ value, onPick, withDefault = false, siteLabel }) {
  return (
    <div className="theme-pick" role="radiogroup" aria-label="طرح رنگی">
      {withDefault && (
        <button type="button" role="radio" aria-checked={value === ''} className={`theme-opt${value === '' ? ' on' : ''}`} onClick={() => onPick('')}>
          <Swatch /><span>پیش‌فرض سایت{siteLabel ? ` (${siteLabel})` : ''}</span>
        </button>
      )}
      {Object.entries(THEMES).map(([key, t]) => (
        <button type="button" key={key} role="radio" aria-checked={value === key} className={`theme-opt${value === key ? ' on' : ''}`} onClick={() => onPick(key)} title={t.label}>
          <Swatch colors={t.swatch} /><span>{t.label}</span>
        </button>
      ))}
    </div>
  )
}
