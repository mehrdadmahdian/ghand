import { useState } from 'react'

// A password field with a show/hide toggle. The toggle is a plain button
// (not tabbable away from the field) with a Persian label for screen readers.
export default function PasswordInput(props) {
  const [shown, setShown] = useState(false)
  return (
    <div className="pw-field">
      <input {...props} className="input" type={shown ? 'text' : 'password'} dir="ltr" />
      <button
        type="button"
        className="pw-toggle"
        onClick={() => setShown((s) => !s)}
        aria-pressed={shown}
        aria-label={shown ? 'پنهان کردن گذرواژه' : 'نمایش گذرواژه'}
      >
        {shown ? 'پنهان' : 'نمایش'}
      </button>
    </div>
  )
}
