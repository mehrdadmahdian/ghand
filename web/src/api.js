// Thin fetch wrapper. Cookies carry the session; the custom header is our CSRF guard.
export class ApiError extends Error {
  constructor(status, message, data) {
    super(message)
    this.status = status
    this.data = data
  }
}

// Shown when the request never reaches the server (offline, blocked, server down).
const NETWORK_ERR = 'اتصال به سرور برقرار نشد. اینترنتت را بررسی کن و دوباره تلاش کن.'

async function request(method, path, body) {
  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'ghande',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, NETWORK_ERR)
  }
  if (res.status === 204) return null
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.error || 'خطایی رخ داد', data)
  return data
}

// upload sends a multipart form (files); the browser sets the boundary header.
async function upload(path, fields) {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.append(k, v)
  let res
  try {
    res = await fetch(`/api${path}`, { method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'ghande' }, body: form })
  } catch {
    throw new ApiError(0, NETWORK_ERR)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.error || (res.status === 413 ? 'فایل خیلی بزرگ است' : 'خطایی رخ داد'), data)
  return data
}

// Library pictures come in three sizes: sm (thumbnail), md (1080), lg (2400).
export const cardImageURL = (img, size = 'lg') => `/api/card-images/${img.key}-${size}.jpg`

export const api = {
  me: () => request('GET', '/auth/me'),
  providers: () => request('GET', '/auth/providers'),
  register: (b) => request('POST', '/auth/register', b),
  login: (b) => request('POST', '/auth/login', b),
  logout: () => request('POST', '/auth/logout'),
  verifyEmail: (token) => request('POST', '/auth/verify', { token }),
  resendVerify: () => request('POST', '/auth/verify/resend'),
  forgotPassword: (email) => request('POST', '/auth/forgot', { email }),
  resetPassword: (token, password) => request('POST', '/auth/reset', { token, password }),
  stats: () => request('GET', '/stats'),
  site: () => request('GET', '/site'),
  setTheme: (theme) => request('PUT', '/me/theme', { theme }),
  words: ({ sort = 'top', q = '', offset = 0, kind = '', filter = '', cat = '' } = {}) =>
    request('GET', `/words?sort=${sort}&kind=${kind}&filter=${filter}&cat=${encodeURIComponent(cat)}&q=${encodeURIComponent(q)}&offset=${offset}`),
  categories: () => request('GET', '/categories'),
  setNoNeed: (id, value, senseId) => request('PUT', `/words/${id}/no-need`, { value, senseId }),
  addSense: (id, b) => request('POST', `/words/${id}/senses`, b),
  editSense: (id, b) => request('PATCH', `/senses/${id}`, b),
  deleteSense: (id) => request('DELETE', `/senses/${id}`),
  word: (id) => request('GET', `/words/${id}`),
  createWord: (b) => request('POST', '/words', b),
  similarWords: (q) => request('GET', `/words/similar?q=${encodeURIComponent(q)}`),
  nearWords: (q) => request('GET', `/words/near?q=${encodeURIComponent(q)}`),
  suggest: (id, b) => request('POST', `/words/${id}/suggestions`, b),
  vote: (id, value) => request('PUT', `/suggestions/${id}/vote`, { value }),
  profile: (username) => request('GET', `/users/${encodeURIComponent(username)}`),
  updateMe: (b) => request('PATCH', '/me', b),
  deleteAccount: (email) => request('DELETE', '/me', { email }),
  editWord: (id, b) => request('PATCH', `/words/${id}`, b),
  editSuggestion: (id, b) => request('PATCH', `/suggestions/${id}`, b),
  follow: (id, on) => request(on ? 'PUT' : 'DELETE', `/words/${id}/follow`),
  setAdult: (value) => request('PUT', '/adult', { value }),
  notifications: () => request('GET', '/notifications'),
  unread: () => request('GET', '/notifications/unread'),
  markRead: (ids = []) => request('POST', '/notifications/read', { ids }),
  notifyPrefs: () => request('GET', '/me/notify'),
  setNotifyPrefs: (prefs) => request('PUT', '/me/notify', { prefs }),
  cardStyle: (id, color, pattern, image = null) => request('PUT', `/words/${id}/card`, { color, pattern, image }),
  cardImages: () => request('GET', '/card-images'),
  report: (id, b) => request('POST', `/words/${id}/report`, b),
  comments: (id) => request('GET', `/words/${id}/comments`),
  comment: (id, body, parentId) => request('POST', `/words/${id}/comments`, { body, parentId: parentId || null }),
  editComment: (id, body) => request('PATCH', `/comments/${id}`, { body }),
  deleteComment: (id) => request('DELETE', `/comments/${id}`),
  addNote: (id, b) => request('POST', `/words/${id}/notes`, b),
  editNote: (id, b) => request('PATCH', `/notes/${id}`, b),
  deleteNote: (id) => request('DELETE', `/notes/${id}`),
  voteComment: (id, on) => request(on ? 'PUT' : 'DELETE', `/comments/${id}/vote`),
  voteNote: (id, on) => request(on ? 'PUT' : 'DELETE', `/notes/${id}/vote`),
  contact: (b) => request('POST', '/contact', b),
  subscribe: (email) => request('POST', '/subscribe', { email }),
  subscribeStatus: () => request('GET', '/subscribe/status'),
  confirmSubscription: (token) => request('POST', `/subscribe/confirm?token=${encodeURIComponent(token)}`),
  unsubscribe: (token) => request('POST', `/unsubscribe${token ? `?token=${encodeURIComponent(token)}` : ''}`),
  admin: {
    overview: () => request('GET', '/admin/overview'),
    reports: (status = 'open') => request('GET', `/admin/reports?status=${status}`),
    resolve: (id, action) => request('POST', `/admin/reports/${id}/resolve`, { action }),
    users: (q = '', filter = '') => request('GET', `/admin/users?q=${encodeURIComponent(q)}&filter=${filter}`),
    block: (id, blocked) => request('POST', `/admin/users/${id}/block`, { blocked }),
    flagUser: (id, flagged, note = '') => request('PUT', `/admin/users/${id}/flag`, { flagged, note }),
    signOut: (id) => request('POST', `/admin/users/${id}/signout`),
    editUser: (id, b) => request('PATCH', `/admin/users/${id}`, b),
    wipeVotes: (id) => request('DELETE', `/admin/users/${id}/votes`),
    deleteContent: (id) => request('DELETE', `/admin/users/${id}/content`),
    deleteUser: (id) => request('DELETE', `/admin/users/${id}`),
    assignRole: (id, roleId) => request('PUT', `/admin/users/${id}/role`, { roleId }),
    roles: () => request('GET', '/admin/roles'),
    createRole: (b) => request('POST', '/admin/roles', b),
    updateRole: (id, b) => request('PUT', `/admin/roles/${id}`, b),
    deleteRole: (id) => request('DELETE', `/admin/roles/${id}`),
    siteTheme: (theme) => request('PUT', '/admin/site/theme', { theme }),
    demo: () => request('GET', '/admin/demo'),
    seedDemo: (users) => request('POST', '/admin/demo/seed', { users }),
    wipeDemo: () => request('POST', '/admin/demo/wipe'),
    log: (offset = 0) => request('GET', `/admin/log?offset=${offset}`),
    words: (q = '') => request('GET', `/admin/words?q=${encodeURIComponent(q)}`),
    hideWord: (id, hidden) => request('POST', `/admin/words/${id}/hide`, { hidden }),
    setWordAdult: (id, value) => request('PUT', `/admin/words/${id}/adult`, { value }),
    setSuggestionAdult: (id, value) => request('PUT', `/admin/suggestions/${id}/adult`, { value }),
    editWord: (id, b) => request('PATCH', `/admin/words/${id}`, b),
    deleteWord: (id) => request('DELETE', `/admin/words/${id}`),
    setWordCategories: (id, ids) => request('PUT', `/admin/words/${id}/categories`, { ids }),
    createCategory: (b) => request('POST', '/admin/categories', b),
    updateCategory: (id, b) => request('PATCH', `/admin/categories/${id}`, b),
    deleteCategory: (id) => request('DELETE', `/admin/categories/${id}`),
    deleteSuggestion: (id) => request('DELETE', `/admin/suggestions/${id}`),
    dupes: (status = 'pending') => request('GET', `/admin/dupes?status=${status}`),
    mergeDupe: (id) => request('POST', `/admin/dupes/${id}/merge`),
    addDupe: (id, b) => request('POST', `/admin/dupes/${id}/add`, b),
    editSuggestion: (id, b) => request('PATCH', `/admin/suggestions/${id}`, b),
    messages: () => request('GET', '/admin/messages'),
    readMessage: (id, read) => request('POST', `/admin/messages/${id}/read`, { read }),
    queue: () => request('GET', '/admin/queue'),
    queueAdd: (words) => request('POST', '/admin/queue', { words }),
    queueSettings: (perDay) => request('PUT', '/admin/queue/settings', { perDay }),
    queuePublish: (id) => request('POST', `/admin/queue/${id}/publish`),
    queueFront: (id) => request('POST', `/admin/queue/${id}/front`),
    queueRemove: (id) => request('DELETE', `/admin/queue/${id}`),
    cardImages: () => request('GET', '/admin/card-images'),
    uploadCardImage: (file, { title = '', category = '', tags = '' } = {}) => upload('/admin/card-images', { file, title, category, tags }),
    editCardImage: (id, b) => request('PATCH', `/admin/card-images/${id}`, b),
    orderCardImages: (ids) => request('PUT', '/admin/card-images/order', { ids }),
    deleteCardImage: (id) => request('DELETE', `/admin/card-images/${id}`),
  },
}

// can reports whether the signed-in person holds a staff permission.
export const can = (user, perm) => !!user && (user.isSuperAdmin || (user.permissions || []).includes(perm))

export const PERMISSIONS = {
  'reports.manage': 'رسیدگی به گزارش‌ها',
  'words.moderate': 'ویرایش، پنهان‌کردن و حذف واژه‌ها',
  'suggestions.moderate': 'ویرایش، حذف و رسمی‌کردن پیشنهادها',
  'talk.moderate': 'ویرایش و حذف گفت‌وگو، شعر و نقل‌قول',
  'users.view': 'دیدن فهرست کاربرها و ایمیل‌ها',
  'users.manage': 'مسدودکردن، ویرایش و حذف کاربرها',
  'queue.manage': 'صف انتشار و تعداد روزانه',
  'messages.read': 'خواندن پیام‌های تماس',
  'images.manage': 'کتابخانه‌ی تصویرهای کارت',
}

// Where an earlier discussion lives, from its address. Anything unknown shows its domain.
const LINK_SITES = [
  [/(^|\.)(x|twitter)\.com$/, 'ایکس'],
  [/(^|\.)instagram\.com$/, 'اینستاگرام'],
  [/(^|\.)(t\.me|telegram\.me)$/, 'تلگرام'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'یوتیوب'],
  [/(^|\.)aparat\.com$/, 'آپارات'],
  [/(^|\.)reddit\.com$/, 'ردیت'],
  [/(^|\.)abadis\.ir$/, 'آبادیس'],
  [/(^|\.)vajehyab\.com$/, 'واژه‌یاب'],
  [/(^|\.)apll\.ir$/, 'فرهنگستان'],
  [/(^|\.)wikipedia\.org$/, 'ویکی‌پدیا'],
]

export function linkSite(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    const hit = LINK_SITES.find(([re]) => re.test(host))
    return hit ? hit[1] : host
  } catch {
    return ''
  }
}

export const NOTE_KINDS = {
  poem: 'شعر',
  quote: 'نقل‌قول',
  usage: 'کاربرد',
}

export const NOTIFY_KINDS = {
  suggestion: { label: 'پیشنهاد تازه', hint: 'کسی برای واژه‌ای که دنبال می‌کنی پیشنهاد داد.' },
  lead: { label: 'عوض‌شدن پیشتاز', hint: 'پیشنهاد اول واژه‌ای که دنبال می‌کنی عوض شد.' },
  votes: { label: 'رأی به پیشنهاد تو', hint: 'پیشنهادت به ۱، ۵، ۱۰، ۲۵، ۵۰ و ۱۰۰ رأی رسید.' },
  comment: { label: 'گفت‌وگو', hint: 'کسی در گفت‌وگوی واژه‌ای که دنبال می‌کنی چیزی نوشت.' },
  reply: { label: 'جواب به تو', hint: 'کسی در گفت‌وگو جواب نوشته‌ی تو را داد.' },
  note: { label: 'شعر و نقل‌قول', hint: 'برای واژه‌ای که دنبال می‌کنی شعر یا نقل‌قولی آمد.' },
  review: { label: 'بررسی واژه‌ی تکراری', hint: 'واژه‌ای که فرستادی از قبل بود و بررسی‌اش تمام شد.' },
}

export const KINDS = {
  find: { label: 'معادل‌یابی', hint: 'معادل فارسی دارد؛ باید بهترینش را پیدا کرد.', pick: 'معادل فارسی دارد' },
  coin: { label: 'واژه‌سازی', hint: 'هیچ معادل فارسی‌ای ندارد؛ باید ساخته شود.', pick: 'هیچ معادلی ندارد' },
}

export const REPORT_REASONS = {
  off_topic: 'ربطی به واژه‌یابی ندارد',
  offensive: 'توهین‌آمیز است',
  spam: 'تبلیغ یا هرزنامه است',
  duplicate: 'تکراری است',
  other: 'دلیل دیگر',
}

const fa = new Intl.NumberFormat('fa-IR')
export const faNum = (n) => fa.format(n ?? 0)

const rtf = new Intl.RelativeTimeFormat('fa', { numeric: 'auto' })
export function timeAgo(iso) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000
  const steps = [
    [60, 'second'], [3600, 'minute', 60], [86400, 'hour', 3600],
    [604800, 'day', 86400], [2629800, 'week', 604800], [31557600, 'month', 2629800],
  ]
  const a = Math.abs(s)
  if (a < 60) return 'همین حالا'
  for (const [limit, unit, div] of steps.slice(1)) {
    if (a < limit) return rtf.format(Math.round(s / div), unit)
  }
  return rtf.format(Math.round(s / 31557600), 'year')
}
