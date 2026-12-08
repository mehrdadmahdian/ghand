import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'

// «۱۸+»: the visitor says they are 18 or older. It is their own word, kept in a
// cookie (and on the account when signed in); nobody's age is checked.

export function useAdult() {
  const { user, setUser } = useAuth()
  const ok = !!user?.adultOk || document.cookie.split('; ').includes('gp_adult=1')
  async function set(value) {
    await api.setAdult(value)
    if (user) setUser({ ...user, adultOk: value })
  }
  return { ok, set }
}

function ConfirmButton({ onDone, className = 'btn btn-primary' }) {
  const { set } = useAdult()
  const [busy, setBusy] = useState(false)
  async function confirm() {
    setBusy(true)
    try {
      await set(true)
      onDone?.()
    } finally {
      setBusy(false)
    }
  }
  return <button className={className} disabled={busy} onClick={confirm}>۱۸ سال یا بیشتر دارم</button>
}

// Shown in place of an 18+ word.
export function AdultGate({ onDone }) {
  return (
    <div className="adult-gate narrow-page">
      <p className="adult-mark">۱۸+</p>
      <p>این واژه فقط برای کسانی است که ۱۸ سال یا بیشتر دارند.</p>
      <div className="adult-actions">
        <ConfirmButton onDone={onDone} />
        <Link to="/" className="btn btn-ghost">بازگشت</Link>
      </div>
      <p className="muted small">سن کسی بررسی نمی‌شود؛ همین گفته‌ی خودت است.</p>
    </div>
  )
}

// One line under a word's suggestions when some are 18+ and hidden.
export function AdultHiddenLine({ count, onDone }) {
  return (
    <p className="adult-line muted small">
      {count === 1 ? 'یک پیشنهاد' : `${new Intl.NumberFormat('fa-IR').format(count)} پیشنهاد`} ۱۸+ پنهان است.
      <ConfirmButton onDone={onDone} className="btn btn-ghost btn-sm" />
    </p>
  )
}
