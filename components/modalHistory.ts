import { useLayoutEffect, useRef, type RefObject } from 'react'

// Keep one history stop for the open stack. A nested record, for example,
// must close before the finding underneath it. No draft text goes in history.
const stack: (() => boolean)[] = []
function markOpen() {
  if (!history.state?.siftwakeModal)
    history.pushState({ ...history.state, siftwakeModal: true }, '', location.href)
}
function back() {
  const top = stack.at(-1)
  if (!top) return
  const closed = top()
  if (!closed || stack.length > 1) markOpen()
}
export function useModalHistory(ref: RefObject<HTMLDialogElement | null>, close: () => void, busy: boolean) {
  const current = useRef({ close, busy })
  const draft = useRef<Element | null>(null)
  useLayoutEffect(() => {
    current.current = { close, busy }
  })
  useLayoutEffect(() => {
    const modal = ref.current!
    function request() {
      if (current.current.busy) return false
      if (
        draft.current &&
        modal.contains(draft.current) &&
        !window.confirm('Discard your unsaved changes? Choose Cancel to keep editing.')
      )
        return false
      current.current.close()
      return true
    }
    function onInput(event: Event) {
      const form = (event.target as Element).closest('form')
      if (form) draft.current = form
    }
    modal.addEventListener('input', onInput)
    if (!stack.length) window.addEventListener('popstate', back)
    stack.push(request)
    markOpen()
    return () => {
      modal.removeEventListener('input', onInput)
      stack.splice(stack.indexOf(request), 1)
      // A save can dismiss several nested panels at once. Only the last one
      // should remove the single history entry shared by the stack.
      if (stack.length) return
      window.removeEventListener('popstate', back)
      // Switching from a finding to its editor often replaces a dialog in one commit.
      queueMicrotask(() => {
        if (!stack.length && history.state?.siftwakeModal) history.back()
      })
    }
  }, [ref])
}
