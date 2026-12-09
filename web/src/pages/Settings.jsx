import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, NOTIFY_KINDS } from '../api'
import { useAuth } from '../auth'
import { THEMES, ThemePicker, useTheme } from '../theme'
import { useAdult } from '../components/adult'

export default function Settings() {
  const { user, setUser } = useAuth()
  const nav = useNavigate()
  const [delEmail, setDelEmail] = useState('')
  const [delErr, setDelErr] = useState('')
  const { choice, site, setChoice } = useTheme()
  const adult = useAdult()
  const [data, setData] = useState(null)
  const [msg, setMsg] = useState('')
  useEffect(() => { if (user) api.notifyPrefs().then(setData) }, [user?.id])

  if (user === undefined) return null
  if (!user) return <div className="empty">برای تنظیمات <Link to="/login">وارد شو</Link>.</div>

  async function toggle(kind, where) {
    const prefs = { ...data.prefs, [kind]: { ...data.prefs[kind], [where]: !data.prefs[kind][where] } }
    setData({ ...data, prefs })
    setMsg('')
    try {
      setData(await api.setNotifyPrefs(prefs))
      setMsg('ذخیره شد.')
    } catch (e) {
      setMsg(e.message)
    }
  }

  return (
    <div className="narrow-page">
      <h1 className="page-title">تنظیمات</h1>
      <section className="settings-block">
        <h2 className="section-title">اعلان‌ها</h2>
        <p className="muted">
          از واژه‌هایی که دنبال می‌کنی باخبر می‌شوی. واژه‌هایی که خودت طرح کرده‌ای یا برایشان پیشنهاد داده‌ای خودبه‌خود دنبال می‌شوند.
          ایمیل‌ها هر چند دقیقه یک‌جا فرستاده می‌شوند، نه یکی‌یکی.
        </p>
        {!data ? <div className="card skeleton" /> : (
          <>
            <table className="prefs">
              <thead><tr><th>چه چیزی</th><th>در سایت</th><th>ایمیل</th></tr></thead>
              <tbody>
                {data.kinds.map((k) => (
                  <tr key={k}>
                    <td><strong>{NOTIFY_KINDS[k]?.label}</strong><span className="muted small">{NOTIFY_KINDS[k]?.hint}</span></td>
                    <td><input type="checkbox" checked={data.prefs[k].site} onChange={() => toggle(k, 'site')} aria-label={`${NOTIFY_KINDS[k]?.label} در سایت`} /></td>
                    <td><input type="checkbox" checked={data.prefs[k].email} onChange={() => toggle(k, 'email')} aria-label={`${NOTIFY_KINDS[k]?.label} با ایمیل`} disabled={!data.emailVerified} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.emailVerified && <p className="muted small">ایمیل حسابت تأیید نشده، پس اعلان ایمیلی برایت فرستاده نمی‌شود. با ورود از راه گوگل، ایمیل تأیید می‌شود.</p>}
            {msg && <p className="small">{msg}</p>}
          </>
        )}
      </section>
      <section className="settings-block">
        <h2 className="section-title">طرح رنگی</h2>
        <p className="muted">سایت را با کدام رنگ‌ها می‌بینی. انتخابت روی حسابت ذخیره می‌شود و در هر دستگاهی که وارد شوی همین را می‌بینی.</p>
        <ThemePicker withDefault value={choice} siteLabel={THEMES[site]?.label} onPick={(t) => setChoice(t)} />
      </section>
      <section className="settings-block">
        <h2 className="section-title">واژه‌های ۱۸+</h2>
        <label className="adult-toggle">
          <input type="checkbox" checked={adult.ok} onChange={() => adult.set(!adult.ok).catch((e) => setMsg(e.message))} />
          ۱۸ سال یا بیشتر دارم و این واژه‌ها را می‌بینم
        </label>
        <p className="muted small">سن کسی بررسی نمی‌شود؛ همین گفته‌ی خودت است.</p>
      </section>
      <section className="settings-block">
        <h2 className="section-title">حذف حساب</h2>
        <p className="muted">
          حساب و رأی‌هایت پاک می‌شود و از فهرست اعلان‌ها و خبرنامه بیرون می‌روی. واژه‌ها و پیشنهادهایی که نوشته‌ای
          می‌مانند، اما دیگر به نامت نیستند. این کار برگشت ندارد.
        </p>
        <form className="form" onSubmit={async (e) => {
          e.preventDefault()
          setDelErr('')
          try {
            await api.deleteAccount(delEmail)
            setUser(null)
            nav('/')
          } catch (err) {
            setDelErr(err.message)
          }
        }}>
          <input className="input" type="email" dir="ltr" value={delEmail} onChange={(e) => setDelEmail(e.target.value)}
            placeholder="ایمیل حسابت را برای تأیید بنویس" required />
          {delErr && <p className="form-error">{delErr}</p>}
          <button className="btn btn-danger">حذف حساب</button>
        </form>
      </section>
      <section className="settings-block">
        <h2 className="section-title">نمایه</h2>
        <p className="muted">نام و معرفی‌ات را از <Link to={`/u/${user.username}`}>صفحه‌ی خودت</Link> عوض کن.</p>
      </section>
    </div>
  )
}
