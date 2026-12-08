import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'

// Both pages ask for a click before acting, so mail scanners that open links
// don't confirm or cancel anything on their own.

export function SubscribeConfirm() {
  const [params] = useSearchParams()
  const [state, setState] = useState('idle')

  async function confirm() {
    setState('busy')
    try { await api.confirmSubscription(params.get('token') || ''); setState('done') } catch { setState('error') }
  }

  return (
    <div className="card form-card narrow center-text">
      {state === 'done' ? (
        <>
          <h1 className="page-title">عضویت تأیید شد</h1>
          <p className="muted">از این پس وقتی واژه‌ی تازه‌ای به رأی نیاز داشته باشد، ایمیل می‌فرستیم.</p>
          <Link to="/" className="btn btn-primary">دیدن واژه‌ها</Link>
        </>
      ) : state === 'error' ? (
        <>
          <h1 className="page-title">این پیوند معتبر نیست</h1>
          <p className="muted">شاید پیش‌تر استفاده یا لغو شده باشد. از صفحه‌ی اصلی دوباره عضو شو.</p>
        </>
      ) : (
        <>
          <h1 className="page-title">تأیید عضویت در خبرنامه</h1>
          <p className="muted">حداکثر روزی یک ایمیل، فقط وقتی واژه‌ی تازه‌ای به رأی نیاز دارد.</p>
          <button className="btn btn-primary" onClick={confirm} disabled={state === 'busy'}>تأیید</button>
        </>
      )}
    </div>
  )
}

export function Unsubscribe() {
  const [params] = useSearchParams()
  const [state, setState] = useState('idle')

  async function go() {
    setState('busy')
    try { await api.unsubscribe(params.get('token') || ''); setState('done') } catch { setState('error') }
  }

  return (
    <div className="card form-card narrow center-text">
      {state === 'done' ? (
        <>
          <h1 className="page-title">عضویتت لغو شد.</h1>
          <p className="muted">هر وقت خواستی، از صفحه‌ی اصلی دوباره عضو شو.</p>
          <Link to="/" className="btn btn-ghost">بازگشت به واژه‌ها</Link>
        </>
      ) : state === 'error' ? (
        <>
          <h1 className="page-title">مشکلی پیش آمد</h1>
          <p className="muted">دوباره امتحان کن یا از صفحه‌ی «تماس» خبر بده.</p>
        </>
      ) : (
        <>
          <h1 className="page-title">لغو خبرنامه</h1>
          <button className="btn btn-primary" onClick={go} disabled={state === 'busy'}>لغو عضویت</button>
        </>
      )}
    </div>
  )
}
