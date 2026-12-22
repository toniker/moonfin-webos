// Sign-in state: restoring a saved session, signing in and out, and switching accounts.
import $L from '../services/i18n.js'
import * as jellyfinApi from '../services/jellyfinApi.js'
import * as multiServerManager from '../services/multiServerManager.js'
import { initStorage, getFromStorage, saveToStorage, removeFromStorage } from '../services/storage.js'
import { clearAnimeMarkerCache } from '../services/animeMarkersApi.js'
import { clearPosterBadges } from '../services/posterBadgesApi.js'
import { resetLibraryScope } from '../services/libraryScope.js'
import { clearMergedTitleReads } from '../services/mergedTitleReads.js'
import { clearMembershipCache } from '../services/itemMembershipService.js'
import { forgetOpenedCopies } from '../utils/mergedCopies.js'
import * as serverSocket from '../services/serverSocket.js'
import * as userDataSync from '../services/userDataSync.js'
import * as remoteControl from '../services/remoteControl.js'
import { stopServerEvents } from './serverEvents.js'
import { parseUrl } from '../utils/urlCompat.js'
import { noteProvedSignIn } from '../utils/signInPin.js'
import { getStore } from './store.js'
import { stopAccess } from './shell/access.js'
import { router } from '../app/router.js'
import { flushSettingsPush } from './settingsSync.js'
import { hydrateServerThemes } from './serverThemes.js'

let stopSession = null

const store = () => getStore()

const serverNameFor = (url, name) => {
  if (name) return name
  try {
    return parseUrl(url).hostname
  } catch (e) {
    return $L('Media Server')
  }
}

export const loadServers = async () => {
  try {
    const [all, unique, active] = await Promise.all([
      multiServerManager.getAllServersArray(),
      multiServerManager.getUniqueServers(),
      multiServerManager.getActiveServer(),
    ])
    if (store()) store().servers = all
    return { all, unique, active }
  } catch (e) {
    console.error('[auth] loading servers failed', e)
    return { all: [], unique: [], active: null }
  }
}

const addressFor = (entry) =>
  Promise.resolve(entry && entry.url)

// The session socket, watched-state sync and remote control belong to whoever is signed in.
const startSession = () => {
  if (stopSession) stopSession()
  serverSocket.connect()
  userDataSync.bindTo(serverSocket.onMessage, jellyfinApi.getUserId())
  remoteControl.bindTo(serverSocket.onMessage)
  const stopReporting = serverSocket.onConnectionChange((open) => {
    if (open) jellyfinApi.reportCapabilities({ unlessRecent: true })
  })
  stopSession = () => {
    stopServerEvents()
    stopReporting()
    remoteControl.reset()
    userDataSync.reset()
    serverSocket.disconnect()
    stopSession = null
  }
}

// These hold one account's answers, and some are keyed by bare item id, so they'd follow the
// user onto the next server or account.
const clearSessionCaches = () => {
  clearAnimeMarkerCache()
  clearPosterBadges()
  resetLibraryScope()
  clearMergedTitleReads()
  clearMembershipCache()
  forgetOpenedCopies()
}

const setSignedIn = ({ url, name, type, user }) => {
  clearSessionCaches()
  const s = store()
  s.serverUrl = url
  s.serverName = name || ''
  s.serverType = type || 'jellyfin'
  s.user = user
  s.userId = user ? user.Id : ''
  s.authenticated = !!user
  if (!user) return
  startSession()
}

const setSignedOut = () => {
  clearSessionCaches()
  if (stopSession) stopSession()
  stopAccess()
  const s = store()
  s.authenticated = false
  s.user = null
  s.userId = ''
}

const restoreTarget = (settings, { all, active }) => {
  const behavior = settings.autoLoginBehavior || (settings.autoLogin === false ? 'disabled' : 'lastUser')
  const autoLogin = behavior !== 'disabled' && settings.alwaysAuthenticate !== true

  let target = active
  if (behavior === 'currentUser' && settings.autoLoginUserId) {
    const pinned = all.find((s) => s.serverId === settings.autoLoginServerId && s.userId === settings.autoLoginUserId)
    if (pinned) target = pinned
  }
  return autoLogin ? target : null
}

// Runs before the first frame, so it only reads local storage.
export const hydrateStartupThemes = async (settings) => {
  if (!settings.customThemeId) return
  const target = restoreTarget(settings, await loadServers())
  if (target) await hydrateServerThemes(target.url)
}

// Restores the saved session, the active account or a pinned one, unless auto login is off.
// `readSignInAhead` sends what signing in will read along with the user's own read.
export const restore = async (readSignInAhead, startupSettings) => {
  await initStorage()
  const [servers, settings] = await Promise.all([
    loadServers(),
    startupSettings === undefined ? getFromStorage('settings') : startupSettings,
    jellyfinApi.initDeviceId(),
  ])
  let target = restoreTarget(settings || {}, servers)
  if (!target) return false
  if (target !== servers.active) await multiServerManager.setActiveServer(target.serverId, target.userId)
  target = { ...target, url: await addressFor(target) }
  const stored = target.serverType || 'jellyfin'
  const signIn = (type) => {
    jellyfinApi.setServer(target.url)
    jellyfinApi.setServerType(type)
    jellyfinApi.setAuth(target.userId, target.accessToken)
    if (readSignInAhead) readSignInAhead()
    return jellyfinApi.api.getUserConfiguration()
  }
  try {
    const user = await signIn(stored)
    setSignedIn({ url: target.url, name: target.name, type: target.serverType, user })
    return true
  } catch (e) {
    console.warn('[auth] saved token no longer works, sign-in needed')
    jellyfinApi.setAuth(null, null)
    return false
  }
}

// Boot starts the restore before it builds the app, so the server answers while the screen is being
// made.
let restoring = null
export const startRestore = (readSignInAhead, startupSettings) => {
  restoring = restore(readSignInAhead, startupSettings)
  // The startup page handles a failure, which can come before that page is listening.
  restoring.catch(() => {})
}
// Roku has its own boot, which doesn't start one.
export const startedRestore = () => restoring || restore()

export const finishSignIn = async (server, result, options = {}) => {
  const { serverName, serverType = 'jellyfin', serverVersion = null } = options
  const name = serverNameFor(server, serverName)
  previous = null
  jellyfinApi.setAuth(result.User.Id, result.AccessToken)
  const saved = await multiServerManager.addServer(
    server, name, result.User.Id, result.User.Name, result.AccessToken, result.User.PrimaryImageTag, serverType, serverVersion
  )
  await multiServerManager.setActiveServer(saved.serverId, result.User.Id)
  await saveToStorage('auth', { serverUrl: server, userId: result.User.Id, token: result.AccessToken, user: result.User })
  loadServers()
  setSignedIn({ url: server, name, type: serverType, user: result.User })
  return result
}

export const login = async (server, username, password, options = {}) => {
  jellyfinApi.setServer(server)
  jellyfinApi.setServerType(options.serverType || 'jellyfin')
  const result = await jellyfinApi.api.authenticateByName(username, password)
  const done = await finishSignIn(server, result, options)
  if (password) noteProvedSignIn(server, result.User.Id)
  return done
}

export const completeQuickConnect = async (server, secret, options = {}) => {
  jellyfinApi.setServer(server)
  const result = await jellyfinApi.api.authenticateQuickConnect(secret)
  const done = await finishSignIn(server, result, options)
  noteProvedSignIn(server, result.User.Id)
  return done
}


// Who was signed in before the last switch, for Back from the next account's PIN.
let previous = null
export const forgetPrevious = () => {
  previous = null
}

// Signs the account from before the switch back in. Answers whether it did.
export const returnToPrevious = async () => {
  const back = previous
  if (!back) return false
  const from = await multiServerManager.getActiveServer()
  const ok = await switchUser(back.serverId, back.userId)
  // Back from that account's own PIN doesn't come here again.
  previous = null
  // If that account can't sign in, the locked profile stays the saved one, so its household is what shows.
  if (!ok && from) await multiServerManager.setActiveServer(from.serverId, from.userId)
  return ok
}

// The api goes back to the signed-in account's server, after a sign-in elsewhere was given up.
export const resumeServer = () => {
  jellyfinApi.setServer(store().serverUrl)
  jellyfinApi.setServerType(store().serverType)
}

export const readUser = async () => {
  store().user = await jellyfinApi.api.getUserConfiguration()
}

export const switchUser = async (serverId, userId) => {
  const before = store().authenticated ? await multiServerManager.getActiveServer() : null
  previous = before && (before.serverId !== serverId || before.userId !== userId) ? before : null
  await remoteControl.runPlayerCommand('stop')
  const ok = await multiServerManager.setActiveServer(serverId, userId)
  if (!ok) return false
  const saved = await multiServerManager.getActiveServer()
  if (!saved) return false
  const active = { ...saved, url: await addressFor(saved) }
  jellyfinApi.setServer(active.url)
  jellyfinApi.setServerType(active.serverType)
  jellyfinApi.setAuth(active.userId, active.accessToken)
  let user
  try {
    user = await jellyfinApi.api.getUserConfiguration()
  } catch (e) {
      jellyfinApi.setAuth(null, null)
      setSignedOut()
      return false
  }
  setSignedIn({ url: active.url, name: active.name, type: active.serverType, user })
  return true
}

// Leaves the account without forgetting it, so it can be picked again (Time's up, Forgot PIN).
export const leaveSession = () => {
  previous = null
  jellyfinApi.setAuth(null, null)
  setSignedOut()
}

const ENDS_LOGIN = new Set(['jellyfin'])

const endLogin = async (entry) => {
  let timer
  const ending = (async () => {
    await jellyfinApi.createApiForServer(entry.url, entry.accessToken, entry.userId, entry.serverType).logout()
  })()
  try {
    await Promise.race([ending, new Promise((resolve) => { timer = setTimeout(resolve, LOGOUT_WAIT_MS) })])
  } catch (e) {
    console.warn('[auth] Ending the login on the server failed:', e)
  } finally {
    clearTimeout(timer)
  }
}
const LOGOUT_WAIT_MS = 5000

export const endLoginIfLast = async (entry) => {
  if (!ENDS_LOGIN.has(entry?.serverType) || !entry.accessToken) return
  const saved = await multiServerManager.getAllServersArray()
  const shared = saved.some((other) => other.accessToken === entry.accessToken)
  if (!shared) await endLogin(entry)
}

export const logout = async () => {
  await remoteControl.runPlayerCommand('stop')
  const active = await multiServerManager.getActiveServer()
  if (active) {
    await multiServerManager.removeServer(active.serverId, active.userId, { keepServer: true })
    // Ended before the next user signs in, since Jellyfin ends every session of this device with the token.
    await endLoginIfLast(active).catch((e) =>
      console.warn('[auth] Reading the saved servers to end the login failed:', e)
    )
  }
  await signInNextOrSignOut()
}

// After the signed-in user's entries are gone: the next saved user takes over, or nobody is signed in.
const signInNextOrSignOut = async () => {
  const remaining = await multiServerManager.getTotalUserCount()
  if (remaining > 0) {
    const next = await multiServerManager.getActiveServer()
    if (next && (await switchUser(next.serverId, next.userId))) return
  }
  await removeFromStorage('auth')
  jellyfinApi.setAuth(null, null)
  await loadServers()
  setSignedOut()
}

// Every saved server goes, including ones kept after their last user signed out, and every login
// with them. Then Sign Out finds nobody left and signs out. A second call while one runs
// waits on that one.
let signingOutAll = null
export const signOutAll = () => {
  if (!signingOutAll) signingOutAll = runSignOutAll().finally(() => { signingOutAll = null })
  return signingOutAll
}
const runSignOutAll = async () => {
  // Playback reports its stop while the logins still work.
  await remoteControl.runPlayerCommand('stop')
  const saved = await multiServerManager.getAllServersArray().catch(() => [])
  const unique = await multiServerManager.getUniqueServers().catch(() => [])
  for (const server of unique) await multiServerManager.removeServer(server.serverId)
  await Promise.all(serverLogins(saved).map(endLogin))
  await logout()
}

// One saved entry per distinct login that can be ended on its server.
const serverLogins = (saved) => saved.filter((e, i) => ENDS_LOGIN.has(e.serverType) && e.accessToken &&
  saved.findIndex((o) => ENDS_LOGIN.has(o.serverType) && o.accessToken === e.accessToken) === i)

// Remove Server on the sign-in screen: the server goes with every user saved on it, and each of
// their logins ends unless another saved entry still uses it. Removing the signed-in user's
// server signs out like Sign Out does: playback stops and settings are pushed first, then the next
// saved user takes over, or nobody. Resolves once that is done, with `wasActive` set when it was
// that user's server. `loggedOut` settles when the server has been told, which an unreachable server can
// hold up for a few seconds. Only a switch to the next user waits on it, as in Sign Out.
export const removeSavedServer = async (serverId) => {
  const active = store().authenticated ? await multiServerManager.getActiveServer() : null
  const wasActive = Boolean(active) && active.serverId === serverId
  if (wasActive) {
    await remoteControl.runPlayerCommand('stop')
    await flushSettingsPush()
  }
  // Read after the push, which may have rotated the tokens.
  const saved = (await multiServerManager.getAllServersArray()).filter((e) => e.serverId === serverId)
  await multiServerManager.removeServer(serverId)
  const loggedOut = Promise.all(serverLogins(saved).map((e) => endLoginIfLast(e))).catch((e) =>
    console.warn('[auth] Ending the logins of a removed server failed:', e)
  )
  if (wasActive) {
    await loggedOut
    await signInNextOrSignOut()
  }
  return { wasActive, loggedOut }
}
