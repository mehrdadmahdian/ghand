// Thin fetch wrapper. Cookies carry the session; the custom header is our CSRF guard.
export class ApiError extends Error {
  constructor(status, message, data) {
    super(message)
    this.status = status
    this.data = data
  }
}

async function request(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'ghande',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (res.status === 204) return null
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.error || 'خطایی رخ داد', data)
  return data
}

export const api = {
  me: () => request('GET', '/auth/me'),
  providers: () => request('GET', '/auth/providers'),
  register: (b) => request('POST', '/auth/register', b),
  login: (b) => request('POST', '/auth/login', b),
  logout: () => request('POST', '/auth/logout'),
  stats: () => request('GET', '/stats'),
  words: ({ sort = 'top', q = '', offset = 0 } = {}) =>
    request('GET', `/words?sort=${sort}&q=${encodeURIComponent(q)}&offset=${offset}`),
  word: (id) => request('GET', `/words/${id}`),
  createWord: (b) => request('POST', '/words', b),
  suggest: (id, b) => request('POST', `/words/${id}/suggestions`, b),
  vote: (id, value) => request('PUT', `/suggestions/${id}/vote`, { value }),
  profile: (username) => request('GET', `/users/${encodeURIComponent(username)}`),
  updateMe: (b) => request('PATCH', '/me', b),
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
