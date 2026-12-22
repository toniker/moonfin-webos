// Pages hand focus to the sidebar from their left edge.
import { focusActivePage } from '../state/pages.js'

let nav = null
export const setNavHandle = (handle) => {
  nav = handle
}

// False when no nav is drawn (a page without chrome), so the caller can keep focus.
export const focusNav = () => {
  if (!nav || !nav.available()) return false
  nav.focus()
  return true
}

export { focusActivePage }
