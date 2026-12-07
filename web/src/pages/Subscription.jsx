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
          <h1 className="page-title">تمومه! 🎉</h1>
          <p className="muted">از این به بعد وقتی واژه‌ی تازه‌ای منتظر رأی بود، خبرت می‌کنیم.</p>
          <Link to="/" className="btn btn-primary">بریم سراغ واژه‌ها</Link>
        </>
      ) : state === 'error' ? (
        <>
          <h1 className="page-title">این پیوند کار نکرد</h1>
          <p className="muted">شاید قبلاً لغو شده. از صفحه‌ی اول دوباره عضو شو.</p>
        </>
      ) : (
        <>
          <h1 className="page-title">خبرنامه رو تأیید می‌کنی؟</h1>
          <p className="muted">روزی حداکثر یک ایمیل، فقط وقتی واژه‌ای منتظر رأی توست.</p>
          <button className="btn btn-primary" onClick={confirm} disabled={state === 'busy'}>آره، تأیید</button>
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
          <h1 className="page-title">باشه، دیگه نمی‌فرستیم.</h1>
          <p className="muted">هر وقت دلت خواست، از صفحه‌ی اول دوباره عضو شو.</p>
          <Link to="/" className="btn btn-ghost">برگرد به واژه‌ها</Link>
        </>
      ) : state === 'error' ? (
        <>
          <h1 className="page-title">یه مشکلی پیش اومد</h1>
          <p className="muted">دوباره امتحان کن یا از «تماس با ما» خبرمون کن.</p>
        </>
      ) : (
        <>
          <h1 className="page-title">دیگه ایمیل نفرستیم؟</h1>
          <button className="btn btn-primary" onClick={go} disabled={state === 'busy'}>آره، لغوش کن</button>
        </>
      )}
    </div>
  )
}
