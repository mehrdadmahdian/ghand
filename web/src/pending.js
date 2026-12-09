// A vote a guest tried to cast before signing in. It is kept for this browser
// tab, and applied once the person is back on the same page and signed in.
const KEY = 'gp_pending_vote'

export function setPendingVote(suggestionId, value, path) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ suggestionId, value, path }))
  } catch {
    // Private mode can refuse storage; the person just votes again after login.
  }
}

// takePendingVote returns the saved vote for this path (and clears it), or null.
export function takePendingVote(path) {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const p = JSON.parse(raw)
    if (p.path !== path) return null
    sessionStorage.removeItem(KEY)
    return p
  } catch {
    return null
  }
}

// safeNext keeps only a path on this site, so the login page can't send people elsewhere.
export function safeNext(next) {
  if (typeof next !== 'string' || next.length > 300) return ''
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return ''
  return next
}
