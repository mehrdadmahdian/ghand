import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from './auth'
import { Avatar, Logo } from './components/ui'
import Home from './pages/Home'
import WordPage from './pages/WordPage'
import NewWord from './pages/NewWord'
import Login from './pages/Login'
import Profile from './pages/Profile'
import { About, Rules } from './pages/Static'
import Contact from './pages/Contact'
import Admin from './pages/Admin'
import { SubscribeConfirm, Unsubscribe } from './pages/Subscription'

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
          <span>قند پارسی</span>
        </Link>

        <nav className="topnav">
          <NavLink to="/" end>واژه‌ها</NavLink>
          <NavLink to="/about">ایده‌ی ما</NavLink>
          <NavLink to="/rules">قوانین</NavLink>
        </nav>

        <div className="topbar-actions">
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
                  <button onClick={() => go(`/u/${user.username}`)}>نمایه‌ی من</button>
                  {user.isAdmin && <button onClick={() => go('/admin')}>مدیریت</button>}
                  <button onClick={() => go('/contact')}>تماس با ما</button>
                  <button onClick={() => { setOpen(false); logout() }}>خروج</button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="btn btn-ghost btn-sm">ورود</Link>
          )}
          <Link to="/new" className="btn btn-primary btn-sm hide-mobile">
            <span aria-hidden>＋</span> واژه‌ی تازه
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
        <span>ایده</span>
      </NavLink>
      <NavLink to="/new" className="bottombar-cta" aria-label="واژه‌ی تازه">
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
          <Logo size={26} />
          <div>
            <strong>قند پارسی</strong>
            <p className="muted">واژه‌ها را خودمان می‌سازیم.</p>
          </div>
        </div>
        <nav className="footer-links">
          <Link to="/about">ایده و مانیفست</Link>
          <Link to="/rules">قوانین</Link>
          <Link to="/contact">تماس با ما</Link>
        </nav>
      </div>
      <p className="credits">
        عکس‌ها از ویکی‌انبار با پروانه‌ی CC BY-SA 4.0:
        {' '}<a href="https://commons.wikimedia.org/wiki/File:Hafeiyeh.jpg" target="_blank" rel="noopener noreferrer">حافظیه از Hassan kiani</a>،
        {' '}<a href="https://commons.wikimedia.org/wiki/File:HG75466.jpg" target="_blank" rel="noopener noreferrer">سعدیه از Herbert karim masihi</a>،
        {' '}<a href="https://commons.wikimedia.org/wiki/File:Hafezieh_morning_view2.jpg" target="_blank" rel="noopener noreferrer">حافظیه از Bernd81</a>
      </p>
    </footer>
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
      <div className="bg-orbs" aria-hidden>
        <span /><span /><span />
      </div>
      <Header />
      <main className="container">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/w/:id" element={<WordPage />} />
          <Route path="/new" element={<NewWord />} />
          <Route path="/login" element={<Login />} />
          <Route path="/u/:username" element={<Profile />} />
          <Route path="/about" element={<About />} />
          <Route path="/rules" element={<Rules />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="/subscribe/confirm" element={<SubscribeConfirm />} />
          <Route path="/unsubscribe" element={<Unsubscribe />} />
          <Route path="*" element={<div className="empty">این صفحه پیدا نشد. <Link to="/">برگرد به خانه</Link></div>} />
        </Routes>
      </main>
      <Footer />
      <BottomBar />
    </>
  )
}
