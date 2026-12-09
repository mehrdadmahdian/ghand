// Checks for the sign-in and recovery forms. They return a Persian message, or '' when all is fine.
export const emailProblem = (e) =>
  !e.trim() ? 'ایمیلت را بنویس.' : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim()) ? '' : 'ایمیل درست به نظر نمی‌رسد. نمونه: name@example.com'

export const passwordProblem = (p) =>
  p.length < 8 ? 'گذرواژه باید دست‌کم ۸ نویسه باشد.' : p.length > 72 ? 'گذرواژه نباید بیشتر از ۷۲ نویسه باشد.' : ''

export const nameProblem = (n) => {
  const len = [...n.trim()].length
  return len < 2 ? 'نام نمایشی باید دست‌کم ۲ نویسه باشد.' : len > 40 ? 'نام نمایشی نباید بیشتر از ۴۰ نویسه باشد.' : ''
}
