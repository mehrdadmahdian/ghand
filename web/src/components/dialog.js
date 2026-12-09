import { useEffect, useRef } from 'react'

// Keeps keyboard focus inside a modal dialog: focus moves in when it opens,
// Tab and Shift+Tab cycle inside it, Escape closes it, and focus goes back to
// whatever had it before. Pass the ref of the element with role="dialog".
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function useDialog(ref, onClose) {
  // Read the latest onClose without re-running the effect (which would move focus).
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const node = ref.current
    const before = document.activeElement
    const items = () => (node ? [...node.querySelectorAll(FOCUSABLE)] : [])

    const first = items()[0]
    ;(first || node)?.focus()
    document.body.style.overflow = 'hidden'

    const onKey = (e) => {
      if (e.key === 'Escape') {
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !node) return
      const list = items()
      if (list.length === 0) {
        e.preventDefault()
        node.focus()
        return
      }
      const head = list[0]
      const tail = list[list.length - 1]
      const cur = document.activeElement
      const outside = !node.contains(cur)
      if (e.shiftKey && (cur === head || outside)) {
        e.preventDefault()
        tail.focus()
      } else if (!e.shiftKey && (cur === tail || outside)) {
        e.preventDefault()
        head.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      if (before && typeof before.focus === 'function') before.focus()
    }
    // Runs once per open: the dialog is mounted when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
