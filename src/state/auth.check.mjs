import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..')
const noop = (names) => names.map((n) => `export const ${n} = () => {}`).join('\n')
const STUBS = {
  'services/storage.js': `const data = (globalThis.__storage = {})
    export const initStorage = async () => {}
    export const getFromStorage = async (k) => (k in data ? JSON.parse(data[k]) : null)
    export const saveToStorage = async (k, v) => { data[k] = JSON.stringify(v) }
    export const removeFromStorage = async (k) => { delete data[k] }`,
  'services/secureFetch.js': `export const platformFetch = async () => ({ ok: false })`,
  'utils/connectionErrors.js': `export const detectServerType = () => null`,
  'services/jellyfinApi.js': `const auth = (globalThis.__auth = { url: null, type: 'jellyfin', userId: null, token: null })
    export const logouts = (globalThis.__logouts = [])
    export const setServer = (u) => { auth.url = u }
    export const setServerType = (t) => { auth.type = t }
    export const setAuth = (id, token) => { auth.userId = id; auth.token = token }
    export const getServerUrl = () => auth.url
    export const getServerType = () => auth.type
    export const getUserId = () => auth.userId
    export const getApiKey = () => auth.token
    export const reportCapabilities = () => {}
    export const initDeviceId = async () => {}
    export const createApiForServer = (url, token, userId, type) => ({
      logout: async () => { logouts.push({ url, token, userId, type, loaded: globalThis.__sessionsLoaded === true, signedInAs: globalThis.__store?.userId }); await globalThis.__logoutGate },
    })
    export const api = { getUserConfiguration: async () => ({ Id: auth.userId, Name: 'user ' + auth.userId }) }`,
  'services/i18n.js': `export default (s) => s`,
  'services/animeMarkersApi.js': noop(['clearAnimeMarkerCache']),
  'services/posterBadgesApi.js': noop(['clearPosterBadges']),
  'services/libraryScope.js': noop(['resetLibraryScope']),
  'services/blockedContentGate.js': noop(['resetBlockedContentGate']),
  'services/mergedTitleReads.js': noop(['clearMergedTitleReads']),
  'services/itemMembershipService.js': noop(['clearMembershipCache']),
  'services/serverSocket.js': noop(['connect', 'disconnect', 'onMessage']) + '\nexport const onConnectionChange = () => () => {}',
  'services/userDataSync.js': noop(['bindTo', 'reset']),
  'services/remoteControl.js': noop(['bindTo', 'reset']) + '\nexport const runPlayerCommand = async () => {}',
  'services/siloSession.js': noop(['onSiloSessionEnded', 'onSiloTokensRotated']) + `
    export const siloServerKey = (u) => u
    export const loadSiloSessions = async () => { globalThis.__sessionsLoaded = true }
    export const siloSessionFor = (server, token) => (globalThis.__siloSessions || []).find((s) => s.server === server && (s.tokens.accessToken === token || s.aliases.includes(token))) || null`,
  'utils/signInPin.js': noop(['noteProvedSignIn']),
  'state/settingsSync.js': `export const flushes = (globalThis.__flushes = [])
    export const flushSettingsPush = async () => { flushes.push(globalThis.__auth.token) }`,
  'state/store.js': `const s = (globalThis.__store = {}); export const getStore = () => s`,
  'state/shell/access.js': noop(['stopAccess']),
  'state/serverEvents.js': noop(['stopServerEvents']),
  'state/serverThemes.js': `export const hydrateServerThemes = async (url) => { globalThis.__hydrated = url }`,
  'app/router.js': `export const router = {}`,
}

registerHooks({
  resolve(spec, ctx, next) {
    if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    const rel = url.startsWith('file:') ? fileURLToPath(url).slice(src.length + 1) : ''
    if (STUBS[rel]) return { format: 'module', shortCircuit: true, source: STUBS[rel] }
    return next(url, ctx)
  },
})
const auth = await import('./auth.js')
const msm = await import('../services/multiServerManager.js')
const { logouts } = await import('../services/jellyfinApi.js')

const SECOND = 'http://second.test'
const JELLYFIN = 'http://jellyfin.test'
const seed = async () => {
  for (const k of Object.keys(globalThis.__storage)) delete globalThis.__storage[k]
  logouts.length = 0
  globalThis.__store.authenticated = false
  globalThis.__store.userId = ''
  const other = await msm.addServer(SECOND, 'Second', 'main', 'Main', 'tok-a', null, 'jellyfin')
  const jf = await msm.addServer(JELLYFIN, 'Jellyfin', 'jf', 'Jelly', 'tok-j', null, 'jellyfin')
  return { other: other.serverId, jf: jf.serverId }
}

const signInAs = async (serverId, userId) => assert.equal(await auth.switchUser(serverId, userId), true)
const savedUsers = async () => (await msm.getAllServersArray()).map((e) => e.userId).sort()

let failures = 0
const test = async (name, fn) => {
  try {
    await fn()
    console.log(`ok   ${name}`)
  } catch (e) {
    failures++
    console.log(`FAIL ${name}\n  ${e.message}`)
  }
}

await test('Startup hydrates the pinned server without switching accounts or contacting it', async () => {
  const ids = await seed()
  await msm.setActiveServer(ids.other, 'main')
  const settings = { customThemeId: 'community', autoLoginBehavior: 'currentUser', autoLoginServerId: ids.jf, autoLoginUserId: 'jf' }
  await auth.hydrateStartupThemes(settings)
  assert.equal(globalThis.__hydrated, JELLYFIN)
  assert.equal((await msm.getActiveServer()).userId, 'main')
  globalThis.__hydrated = null
  await auth.hydrateStartupThemes({ ...settings, alwaysAuthenticate: true })
  assert.equal(globalThis.__hydrated, null)
})

await test('Giving up a sign-in on another server puts the api back on the signed-in one', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  Object.assign(globalThis.__auth, { url: SECOND, type: 'jellyfin' })
  auth.resumeServer()
  assert.deepEqual([globalThis.__auth.url, globalThis.__auth.type], [JELLYFIN, 'jellyfin'])
})

await test('Sign Out of a Jellyfin user ends its token on the server and leaves the other server alone', async () => {
  const ids = await seed()
  await signInAs(ids.jf, 'jf')
  await auth.logout()
  assert.deepEqual(await savedUsers(), ['main'])
  assert.deepEqual(logouts.map((l) => [l.url, l.token, l.type]), [[JELLYFIN, 'tok-j', 'jellyfin']])
  assert.equal(logouts[0].signedInAs, 'jf', 'ended before the next user signed in')
})

await test('A Jellyfin token another saved entry still holds is not ended', async () => {
  const ids = await seed()
  await msm.addServer('http://jellyfin-alias.test', 'Jellyfin 2', 'jf', 'Jelly', 'tok-j', null, 'jellyfin')
  await (await auth.removeSavedServer(ids.jf)).loggedOut
  assert.equal(logouts.length, 0)
})

await test('Remove Server on a Jellyfin server ends its token only', async () => {
  const ids = await seed()
  await (await auth.removeSavedServer(ids.jf)).loggedOut
  assert.deepEqual(await savedUsers(), ['main'])
  assert.deepEqual(logouts.map((l) => [l.url, l.token, l.type]), [[JELLYFIN, 'tok-j', 'jellyfin']])
})

for (const type of ['emby','silo','plex']) {
  await test('Reject ' + type, async () => {
    await assert.rejects(msm.addServer(SECOND, 'Unsupported', 'id', 'User', 'token', null, type), /Only Jellyfin/)
  })
}

await test('Old provider accounts stay saved but cannot become active', async () => {
  const { other, jf } = await seed()
  const servers = await msm.getAllServers()
  servers[other].serverType = 'plex'
  globalThis.__storage.jellyfin_servers = JSON.stringify(servers)
  assert.equal(await msm.setActiveServer(other, 'main'), false)
  assert.deepEqual(await savedUsers(), ['jf'])
  assert.equal(await msm.hasMultipleServers(), false)
  assert.equal(await msm.getTotalUserCount(), 1)
  await msm.setActiveServer(jf, 'jf')
  await msm.removeServer(jf)
  assert.equal(await msm.getActiveServer(), null)
  assert.equal((await msm.getAllServers())[other].serverType, 'plex')
})

if (failures) {
  console.log(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nall passed')
