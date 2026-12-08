import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, faNum, NOTIFY_KINDS, timeAgo } from '../api'
import { useAuth } from '../auth'

function Line({ n }) {
  const word = n.wordId ? <Link to={`/w/${n.wordId}`}>{n.wordTerm}</Link> : n.wordTerm
  switch (n.kind) {
    case 'suggestion':
      return <>{n.actor ? <Link to={`/u/${n.actor.username}`}>{n.actor.displayName}</Link> : 'کسی'} برای «{word}» پیشنهاد داد: <strong>{n.suggestion}</strong></>
    case 'lead':
      return <>در «{word}» حالا <strong>{n.suggestion}</strong> جلوست.</>
    case 'votes':
      return <>پیشنهاد تو، <strong>{n.suggestion}</strong> برای «{word}»، به {faNum(Number(n.detail))} رأی رسید.</>
    case 'comment':
      return <>{n.actor ? <Link to={`/u/${n.actor.username}`}>{n.actor.displayName}</Link> : 'کسی'} در <Link to={`/w/${n.wordId}/talk`}>گفت‌وگوی «{n.wordTerm}»</Link> نوشت: {n.detail}</>
    case 'reply':
      return <>{n.actor ? <Link to={`/u/${n.actor.username}`}>{n.actor.displayName}</Link> : 'کسی'} در <Link to={`/w/${n.wordId}/talk`}>گفت‌وگوی «{n.wordTerm}»</Link> جوابت را داد: {n.detail}</>
    case 'note':
      return <>برای «{word}» شعر یا نقل‌قول تازه آمد: {n.detail}</>
    case 'review':
      return n.detail === 'added'
        ? <>«{word}» که فرستادی بررسی شد و جداگانه منتشر شد.</>
        : <>«{word}» از قبل در سایت بود؛ پیشنهادهایت به همان واژه اضافه شد.</>
    default:
      return word
  }
}

export default function Notifications() {
  const { user } = useAuth()
  const [list, setList] = useState(null)
  useEffect(() => {
    if (!user) return
    api.notifications().then((d) => {
      setList(d.notifications)
      if (d.notifications.some((n) => !n.read)) api.markRead().then(() => window.dispatchEvent(new Event('notify-read')))
    })
  }, [user?.id])

  if (user === undefined) return null
  if (!user) return <div className="empty">برای دیدن اعلان‌ها <Link to="/login">وارد شو</Link>.</div>
  return (
    <div className="narrow-page">
      <div className="page-head-row">
        <h1 className="page-title">اعلان‌ها</h1>
        <Link to="/settings" className="btn btn-ghost btn-sm">تنظیم اعلان‌ها</Link>
      </div>
      {!list ? <div className="card skeleton" /> : list.length === 0 ? (
        <div className="empty">هنوز اعلانی نداری. واژه‌ها را دنبال کن تا از پیشنهادهای تازه باخبر شوی.</div>
      ) : (
        <ol className="notify-list">
          {list.map((n) => (
            <li key={n.id} className={n.read ? '' : 'unread'}>
              <span className="notify-kind">{NOTIFY_KINDS[n.kind]?.label}</span>
              <p><Line n={n} /></p>
              <time className="muted small">{timeAgo(n.createdAt)}</time>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
