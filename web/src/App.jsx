import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from './auth'
import { Avatar, Logo } from './components/ui'
import Home from './pages/Home'
import WordPage from './pages/WordPage'
import NewWord from './pages/NewWord'
import Login from './pages/Login'
import Profile from './pages/Profile'

function Header() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link to="/" className="brand" aria-label="قند پارسی">
          <Logo />
          <span>قند پارسی</span>
        </Link>

        <nav className="topnav">
          <NavLink to="/" end>واژه‌ها</NavLink>
          <NavLink to="/new">به رأی بگذار</NavLink>
        </nav>

        <div className="topbar-actions">
          {user === undefined ? null : user ? (
            <div className="menu">
              <button className="avatar-btn" onClick={() => setOpen((o) => !o)} aria-label="منوی حساب">
                <Avatar user={user} size={36} />
              </button>
              {open && (
                <div className="menu-pop" onMouseLeave={() => setOpen(false)}>
                  <div className="menu-head">
                    <strong>{user.displayName}</strong>
                    <span dir="ltr">@{user.username}</span>
                  </div>
                  <button onClick={() => { setOpen(false); nav(`/u/${user.username}`) }}>پروفایل من</button>
                  <button onClick={() => { setOpen(false); logout() }}>خروج</button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="btn btn-ghost">ورود</Link>
          )}
          <Link to="/new" className="btn btn-primary btn-sm">
            <span aria-hidden>＋</span> واژه‌ی تازه
          </Link>
        </div>
      </div>
    </header>
  )
}

export default function App() {
  return (
    <>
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
          <Route path="*" element={<div className="empty">این صفحه پیدا نشد.</div>} />
        </Routes>
      </main>
      <footer className="footer">
        <p>قند پارسی — واژه‌ها را مردم می‌سازند. <span className="muted">«شکرشکن شوند همه طوطیان هند، زین قند پارسی که به بنگاله می‌رود»</span></p>
      </footer>
    </>
  )
}
