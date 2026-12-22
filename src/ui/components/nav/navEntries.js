import $L from '../../../services/i18n.js'
import * as settings from '../../../state/settings.js'
import { seerrState } from '../../../state/seerr.js'
import { shellApp } from '../../../state/shell/shellState.js'
import { routeForLibrary } from '../../../state/libraryRoutes.js'
import { focusActivePage } from '../../../state/pages.js'
import { goHome } from '../library/goHome.js'
import { librariesForNav } from '../../../utils/liveTvLibrary.js'
import { libraryIcon } from '../../../utils/libraryLook.js'

export const navVisibility = (store) => {
  const seerr = store.seerrAvailable || store.seerrName ? seerrState() : seerrState()
  const libraries = store.libraries || []

  const navLibraries = librariesForNav(libraries)
  return {
    showSeerr: !!(seerr.enabled || seerr.issuesOnly),
    navLibraries,
    seerrLabel: seerr.displayName || store.seerrName || 'Seerr',
    showClock: settings.get('showClock') !== false,
  }
}

const libraryEntry = (lib) => ({ key: `library:${lib._serverId || ''}:${lib._serverUserId || ''}:${lib.Id}`, view: lib.Id, label: lib.Name, icon: libraryIcon(lib), library: lib })

export const navEntries = (vis) => {
  const entries = []
  entries.push({ key: 'home', view: 'home', label: $L('Home'), icon: 'icons/nav_home.webp', route: '/home' })
  entries.push({ key: 'search', view: 'search', label: $L('Search'), icon: 'icons/nav_search.webp', route: '/search' })
  if (vis.showSeerr) entries.push({ key: 'discover', view: 'seerr', label: vis.seerrLabel, icon: 'icons/nav_seerr.webp', route: '/seerr' })
  entries.push(...vis.navLibraries.map(libraryEntry))
  entries.push({ key: 'settings', view: 'settings', label: $L('Settings'), icon: 'icons/nav_settings.webp', route: '/settings' })
  entries.forEach((e, i) => {
    e.slot = i + 1
  })
  return entries
}

export const openEntry = (nav, entry) => {
  if (!entry) return
  const app = shellApp()
  if (entry.library) {
    nav.$store.navSection = entry.library.Id
    nav.$router.to(routeForLibrary(entry.library), { library: entry.library })
    return
  }
  if (entry.action === 'account') {
    if (app) app.openAccount()
    return
  }
  // Selecting the current page returns focus without reopening it.
  if (entry.route && nav.$router.currentRoute && nav.$router.currentRoute.path === entry.route) {
    focusActivePage()
    return
  }
  // Home drops the screens opened since and comes back from the history, rather than a second Home
  // being built on top of it.
  if (entry.route === '/home') return goHome(nav)
  if (entry.view) nav.$store.navSection = entry.view
  if (entry.route) nav.$router.to(entry.route)
}
