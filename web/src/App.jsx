import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from './auth'
import { Avatar, Logo } from './components/ui'
import Home from './pages/Home'
import WordPage from './pages/WordPage'
import Talk from './pages/Talk'
import NewWord from './pages/NewWord'
import Login from './pages/Login'
import Profile from './pages/Profile'
import { About, Rules } from './pages/Static'
import Contact from './pages/Contact'
import Admin from './pages/Admin'
import { SubscribeConfirm, Unsubscribe } from './pages/Subscription'
import Notifications from './pages/Notifications'
import Settings from './pages/Settings'
import { ForgotPassword, ResetPassword, VerifyEmail } from './pages/Recovery'
import { api } from './api'

// Bell with the number of unread notifications; checks once a minute.
function Bell() {
  const [n, setN] = useState(0)
  const { pathname } = useLocation()
  useEffect(() => {
    let alive = true
    const check = () => api.unread().then((d) => alive && setN(d.unread)).catch(() => {})
    check()
    const t = setInterval(check, 60000)
    const onRead = () => setN(0)
    window.addEventListener('notify-read', onRead)
    return () => { alive = false; clearInterval(t); window.removeEventListener('notify-read', onRead) }
  }, [pathname])
  return (
    <Link to="/notifications" className="bell" aria-label={n ? `${n} اعلان تازه` : 'اعلان‌ها'}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3a1.5 1.5 0 0 0-3 0v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1z" /></svg>
      {n > 0 && <span className="bell-n">{n > 99 ? '۹۹+' : new Intl.NumberFormat('fa-IR').format(n)}</span>}
    </Link>
  )
}

function Header() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const go = (to) => { setOpen(false); nav(to) }

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link to="/" className="brand" aria-label="قند پارسی">
          <Logo />
        </Link>

        <nav className="topnav">
          <NavLink to="/" end>واژه‌ها</NavLink>
          <NavLink to="/about">درباره</NavLink>
          <NavLink to="/rules">قوانین</NavLink>
        </nav>

        <div className="topbar-actions">
          {user && <Bell />}
          {user === undefined ? null : user ? (
            <div className="menu" ref={ref}>
              <button className="avatar-btn" onClick={() => setOpen((o) => !o)} aria-label="منوی حساب" aria-expanded={open}>
                <Avatar user={user} size={36} />
              </button>
              {open && (
                <div className="menu-pop">
                  <div className="menu-head">
                    <strong>{user.displayName}</strong>
                    <span dir="ltr">@{user.username}</span>
                  </div>
                  <button onClick={() => go(`/u/${user.username}`)}>صفحه‌ی من</button>
                  <button onClick={() => go('/notifications')}>اعلان‌ها</button>
                  <button onClick={() => go('/settings')}>تنظیمات</button>
                  {user.isAdmin && <button onClick={() => go('/admin')}>مدیریت</button>}
                  <button onClick={() => go('/rules')}>قوانین</button>
                  <button onClick={() => go('/contact')}>تماس با ما</button>
                  <button onClick={() => { setOpen(false); logout() }}>خروج</button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="btn btn-ghost btn-sm">ورود</Link>
          )}
          <Link to="/new" className="btn btn-primary btn-sm hide-mobile">
            طرح واژه
          </Link>
        </div>
      </div>
    </header>
  )
}

// App-like bottom bar on phones.
function BottomBar() {
  const { user } = useAuth()
  const Icon = ({ d }) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d={d} fill="currentColor" /></svg>
  return (
    <nav className="bottombar" aria-label="ناوبری">
      <NavLink to="/" end>
        <Icon d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" />
        <span>واژه‌ها</span>
      </NavLink>
      <NavLink to="/about">
        <Icon d="M12 2a7 7 0 0 1 4 12.7V17a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-2.3A7 7 0 0 1 12 2zm-2 18h4v1a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1z" />
        <span>درباره</span>
      </NavLink>
      <NavLink to="/new" className="bottombar-cta" aria-label="طرح واژه">
        <span className="plus">＋</span>
      </NavLink>
      <NavLink to="/contact">
        <Icon d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm8 7 7.5-5h-15z" />
        <span>تماس</span>
      </NavLink>
      <NavLink to={user ? `/u/${user.username}` : '/login'}>
        {user ? <Avatar user={user} size={24} /> : <Icon d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-5 0-9 2.5-9 5.5V22h18v-2.5C21 16.5 17 14 12 14z" />}
        <span>{user ? 'من' : 'ورود'}</span>
      </NavLink>
    </nav>
  )
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <Logo />
          <p>جایی برای پیدا کردن و ساختن معادل فارسی واژه‌های فرنگی، با پیشنهاد و رأی همه.</p>
        </div>
        <div className="footer-side">
          <nav className="footer-links" aria-label="پیوندها">
            <Link to="/about">درباره</Link>
            <Link to="/rules">قوانین</Link>
            <Link to="/contact">تماس</Link>
          </nav>
        </div>
      </div>
      <p className="footer-note">پیشنهادها و رأی‌ها مال همه است و آزادانه می‌شود از آن‌ها استفاده کرد.</p>
    </footer>
  )
}

// Shown to a signed-in person whose address isn't confirmed yet.
function VerifyBanner() {
  const { user } = useAuth()
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState('')
  if (!user || user.emailVerified) return null
  const resend = () => api.resendVerify().then(() => setSent(true)).catch((e) => setErr(e.message))
  return (
    <div className="verify-banner" role="status">
      <span>ایمیلت هنوز تأیید نشده. برای رأی دادن و پیشنهاد باید تأییدش کنی.</span>
      {sent ? <span> پیوند تازه فرستاده شد.</span> : <button className="link" onClick={resend}>ارسال دوباره</button>}
      {err && <span className="form-error">{err}</span>}
    </div>
  )
}

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

export default function App() {
  return (
    <>
      <ScrollTop />
      <Header />
      <VerifyBanner />
      <main className="container">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/w/:id" element={<WordPage />} />
          <Route path="/w/:id/talk" element={<Talk />} />
          <Route path="/new" element={<NewWord />} />
          <Route path="/login" element={<Login />} />
          <Route path="/u/:username" element={<Profile />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/about" element={<About />} />
          <Route path="/rules" element={<Rules />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="/subscribe/confirm" element={<SubscribeConfirm />} />
          <Route path="/unsubscribe" element={<Unsubscribe />} />
          <Route path="/verify" element={<VerifyEmail />} />
          <Route path="/forgot" element={<ForgotPassword />} />
          <Route path="/reset" element={<ResetPassword />} />
          <Route path="*" element={<div className="empty">این صفحه پیدا نشد. <Link to="/">بازگشت به صفحه‌ی اصلی</Link></div>} />
        </Routes>
      </main>
      <Footer />
      <BottomBar />
    </>
  )
}
