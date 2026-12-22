import $L from './services/i18n.js'
import { For, Show, batch, createEffect, createMemo, createSignal, lazy, on, onCleanup, onMount, untrack } from 'solid-js'
import { activeElement } from '@solidtv/solid'
import { useFocusManager } from '@solidtv/solid/primitives'
import { HashRouter } from '@solidtv/solid/primitives/router'
import { Route } from '@solidjs/router'
import NavBar from './ui/components/NavBar.jsx'
import Toast from './ui/components/Toast.jsx'
import Dialog from './ui/components/Dialog.jsx'
import TimesUp from './ui/components/shell/TimesUp.jsx'
import NoConnection, { ConnectionBanner } from './ui/components/shell/NoConnection.jsx'
import NotificationToast from './ui/components/shell/NotificationToast.jsx'
import SeasonalTheme from './ui/components/shell/SeasonalTheme.jsx'
import MergedCopyPicker from './ui/components/modals/MergedCopyPicker.jsx'
import ItemMenuHost, { DetailModals } from './ui/components/modals/ItemMenuHost.jsx'
import { PageStack, isInside } from './app/PageStack.jsx'
import { KEY_MAP } from './app/keys.js'
import { current, entries, router, setRouterHooks } from './app/router.js'
import { focusNav, focusNavEntry } from './app/focus.js'
import { focusActivePage } from './state/pages.js'
import { Details } from './routes.js'
import { stopThemeMusic } from './state/themeMusic.js'
import * as auth from './state/auth.js'
import * as settings from './state/settings.js'
import { getStore, toast } from './state/store.js'
import { flushSettingsPush } from './state/settingsSync.js'
import { shell, setShellApp } from './state/shell/shellState.js'
import { startIdle, wake } from './state/shell/idle.js'
import { markPopupsRead, pendingPopups } from './state/shell/messages.js'
import { startConnection } from './state/shell/connection.js'
import { releaseVideos, startLifecycle } from './state/shell/lifecycle.js'
import { dismissUpdate, scheduleUpdateCheck } from './state/shell/update.js'
import { requestExit } from './state/shell/exit.js'
import { checkSeerr, seerrState } from './state/seerr.js'
import { configureIncomplete } from './ui/components/livetv/incompleteSetup.js'
import { theme } from './ui/theme.js'
import { getPlatform, isVega } from './platform.js'
import { activateApp, exitApp } from './utils/appLifecycle.js'
import { setupPlatformLifecycle } from './services/video.js'
import { recheckAccess } from './state/shell/access.js'
import { afterHomeReady } from './utils/homeReady.js'
import { copiesOf, hasMergedCopies, mergesLibraries, rememberOpenedCopies } from './utils/mergedCopies.js'
import { findEveryCopy } from './services/mergedTitleReads.js'
import { hasMultipleServers } from './services/multiServerManager.js'
import * as remoteControl from './services/remoteControl.js'
import { offerRemoteSearch } from './pages/Search/remoteSearch.js'
import { startPointer } from './app/pointer.js'
import PointerRing from './ui/components/PointerRing.jsx'
import { detailSettingsStyle } from './state/themeTrees.js'

// Home's first frame needs none of these, and they were a quarter of the code a TV compiled before it.
// Each loads when it's first opened, or in the background once Home has shown (preloadNext).
const ShuffleOverlay = lazy(() => import('./ui/components/library/ShuffleOverlay.jsx'))
const AccountMenu = lazy(() => import('./ui/components/shell/AccountMenu.jsx'))
const AvatarPicker = lazy(() => import('./ui/components/shell/AvatarPicker.jsx'))
const ServerMessages = lazy(() => import('./ui/components/shell/ServerMessages.jsx'))
const UpdateNotification = lazy(() => import('./ui/components/shell/UpdateNotification.jsx'))
const Screensaver = lazy(() => import('./ui/components/shell/Screensaver.jsx'))
const PRELOADS = [Details, DetailModals, AccountMenu, ShuffleOverlay, ServerMessages, AvatarPicker, UpdateNotification, Screensaver]

if (import.meta.env.VITE_LAB) import('./ui/components/shell/lab/Lab.jsx')

// The page behind the canvas is painted in the theme's background, which shows wherever the canvas
// is clear. The Tizen player clears it, since AVPlay draws under the whole page.
const cssColor = (c) => {
  const ch = (i) => parseInt(c.slice(i, i + 2), 16)
  return `rgba(${ch(1)}, ${ch(3)}, ${ch(5)}, ${(c.length > 7 ? ch(7) : 255) / 255})`
}
const paintPage = (css) => {
  document.documentElement.style.background = css
  document.body.style.background = css
}

// The screens before Home, which draw no nav bar and never get the screensaver.
const GATE_ROUTES = ['/', '/login', '/pin', '/setup']
const NO_NAV =
  /^\/(library|genre|genres|favorites|livetv|recordings|player|trailer|seerr\/browse)(\/|$)/
// While Time's up shows, Back and the arrows reach nothing behind it.
const SWALLOW = { 8: 1, 27: 1, 461: 1, 10009: 1, 37: 1, 38: 1, 39: 1, 40: 1 }
// The screensaver stays built through its 1s fade out.
const SAVER_FADE_MS = 1000

// Each overlay sits in a container of its own, so it keeps its place in the draw order whenever it
// mounts. Plain modules reach the shell through shellApp() (state/shell/shellState.js).
const Shell = (props) => {
  const store = getStore()
  let exitRef
  let timesUpRef
  let pickerRef
  const routePath = createMemo(() => router.state.path || '/')
  const atPlayer = createMemo(() => routePath().indexOf('/player') === 0)
  const [overlay, setOverlay] = createSignal('')
  const [saverBuilt, setSaverBuilt] = createSignal(false)
  const [notes, setNotes] = createSignal({ streamNote: null, remoteNote: null })
  const refs = {}
  let toNav = false
  // The nav entry an overlay was opened from, which focus goes back to when the nav style can, and
  // the page it opened over.
  let navEntry = null
  let navPage = null
  let fresh = false

  // No nav over the sign-in gates, the player, the pages that bring their own
  // header. A trailer only fades it, through store.navVisible.
  const chrome = createMemo(() => store.authenticated && GATE_ROUTES.indexOf(routePath()) < 0 && !NO_NAV.test(routePath()))
  const pageBackground = createMemo(() => {
    const t = theme()
    const playing = routePath().indexOf('/player') === 0
    // The bars around the picture are black, whatever the theme.
    if (playing) return getPlatform() === 'tizen' ? 'transparent' : '#000'
    return cssColor(t.background)
  })
  createEffect(on(pageBackground, paintPage))
  const seasonalOn = () => overlay() !== 'shuffle' && !shell.saver && routePath() === '/home'
  let saverTimer = null
  createEffect(
    on(
      () => shell.saver,
      (on) => {
        clearTimeout(saverTimer)
        if (on) setSaverBuilt(true)
        else saverTimer = setTimeout(() => setSaverBuilt(false), SAVER_FADE_MS)
      },
      { defer: true },
    ),
  )
  onCleanup(() => clearTimeout(saverTimer))

  // A gate, a dialog or Time's up is on screen. The screensaver keeps its own list (state/shell/idle.js).
  const shellBusy = () => GATE_ROUTES.indexOf(routePath()) >= 0 || !!overlay() || shell.timesUp
  const restoreFocus = () => {
    if (shell.timesUp && timesUpRef) timesUpRef.setFocus()
    else if (refs[overlay()]) refs[overlay()].setFocus()
    else if (toNav && chrome() && ((navEntry && focusNavEntry(navEntry)) || focusNav())) return
    else focusActivePage()
  }
  const openOverlay = (name, nav) => {
    toNav = !!nav
    navEntry = typeof nav === 'string' ? nav : null
    navPage = navEntry ? current() : null
    setOverlay(name)
  }
  const closeOverlay = () => {
    setOverlay('')
    if (!app.maybeUpdate()) restoreFocus()
  }
  const setNote = (slot, note) => setNotes({ ...untrack(notes), [slot]: note || null })

  // The newly signed-in account goes through the gates from the startup screen, since Home can't
  // be navigated to from Home itself.
  const resumeAs = () => router.to('/', { resume: true }, { inHistory: false })

  const app = {
    $router: router,
    get overlay() {
      return overlay()
    },
    get quickLook() {
      return Boolean(ql())
    },
    closeOverlay,
    freshStart() {
      fresh = true
    },
    openExit() {
      openOverlay('exit', false)
      if (!exitRef) return
      exitRef.select('cancel')
      exitRef.setFocus()
    },
    onDialog(id) {
      if (overlay() === 'exit' && id === 'exit') {
        releaseVideos()
        exitApp()
      } else closeOverlay()
    },
    openAccount() {
      openOverlay('account', true)
    },
    openMessages(nav = true) {
      openOverlay('messages', nav)
    },
    openShuffle() {
      if (store.authenticated) openOverlay('shuffle', 'shuffle')
    },
    maybeUpdate() {
      if (!shell.update || overlay() || shell.timesUp || !store.authenticated || GATE_ROUTES.indexOf(routePath()) >= 0) return false
      openOverlay('update', false)
      return true
    },
    // The version counts as seen once closed, so the panel isn't offered again on the way out.
    onUpdateClose() {
      setOverlay('')
      restoreFocus()
      dismissUpdate()
    },
    // Messages the admin set to open the window do, once Home is up and nothing else is.
    maybePopup() {
      if (!pendingPopups().length || shellBusy() || routePath() !== '/home') return
      markPopupsRead()
      app.openMessages(false)
    },
    async onAccountMenu(action, account) {
      // The avatar picker replaces the account menu, and Back in it returns focus to the nav.
      if (action === 'avatar') return openOverlay('avatar', true)
      closeOverlay()
      if (action === 'close') return
      if (action === 'addUser' || action === 'addServer') return router.to('/login', { mode: action }, { inHistory: false })
      await flushSettingsPush()
      if (action === 'switch') {
        if (await auth.switchUser(account.serverId, account.userId)) return resumeAs()
        toast($L('That account needs to sign in again.'))
      } else if (action === 'signOut') {
        // logout moves to the next saved account when there is one.
        await auth.logout()
        if (store.authenticated) return resumeAs()
      } else if (action === 'signOutAll') {
        await auth.signOutAll()
        if (store.authenticated) return resumeAs()
      }
      router.to('/login', {}, { inHistory: false })
    },
    onTimesUp() {
      stopThemeMusic()
      setOverlay('')
      if (/^\/(player|trailer)(\/|$)/.test(routePath())) router.to('/home')
    },
    // The account stays saved, so it can be picked again once its hours are back.
    onTimesUpSwitch() {
      auth.leaveSession()
      router.to('/login', {}, { inHistory: false })
    },
    // The connection check found the session gone, so the account signs in again.
    sessionExpired() {
      auth.leaveSession()
      router.to('/login', {}, { inHistory: false })
    },
    showRemoteMessage(text, header) {
      setNote('remoteNote', { key: Date.now(), title: (header && header.trim()) || $L('Remote message'), body: text })
    },
    // The player closed because an admin ended its Silo session, so the screen it returns to says why.
    // An admin's reason for ending it, when Silo gave one, goes under.
    showEndedOnServer(reason) {
      setNote('remoteNote', { key: Date.now(), title: $L('Playback was ended on the Silo server.'), body: reason })
    },
    // The plugin's notifications as they arrive (state/serverEvents.js).
    showStreamNotification(event) {
      const title = event && typeof event.title === 'string' ? event.title : ''
      const body = event && typeof event.body === 'string' ? event.body : ''
      if (title || body) setNote('streamNote', { key: Date.now(), title, body })
    },
    onNoteDone(slot) {
      setNote(slot, null)
    },
  }
  setShellApp(app)


  // A title several servers hold, from a merged library, first asks which server's copy to open,
  // and with Merge Libraries by Type on every title is looked up on the other servers first. Only
  // the latest pick opens.
  // shortcut: it needs the card in the navigation's data ({ item }), which only some pages pass, and
  // the route carries just the copy's id. Pass the item from every page to cover them all.
  let copyBypass = false
  let copyTicket = 0
  const copyFor = async (to) => {
    const item = to && to.data && to.data.item
    if (copyBypass || !item || !/^\/(details|player)\//.test(String(to.path || ''))) {
      copyBypass = false
      return true
    }
    const ticket = ++copyTicket
    let card = item
    if (!hasMergedCopies(card) && mergesLibraries(settings.all(), await hasMultipleServers().catch(() => false))) {
      card = await findEveryCopy(item).catch(() => item)
    }
    if (ticket !== copyTicket || !hasMergedCopies(card)) return ticket === copyTicket
    const copy = await pickerRef.pick(card)
    if (ticket !== copyTicket) return false
    if (!copy) {
      focusActivePage()
      return false
    }
    // Every copy is remembered so the page of the one that opens can switch to the others.
    rememberOpenedCopies(copiesOf(card))
    to.data.item = copy
    if (copy.Id === item.Id) return true
    // The router opens what this returns in place of the card's own copy.
    copyBypass = true
    return { path: String(to.path).replace(item.Id, copy.Id), data: to.data, options: to.options }
  }

  // Quick Look opens a picked title in a drawer over the screen or drawer it was picked on. A drawer
  // belongs to its screen's stack entry, so leaving the screen puts it away and coming back brings
  // it back.
  const [ql, setQl] = createSignal(null)
  // A put-away drawer stays built and hidden, so coming back to its screen doesn't load it again.
  const [qlParked, setQlParked] = createSignal(null)
  let qlBypass = false
  // Every title in the chain keeps its own drawer mounted, the covered ones too.
  const drawers = createMemo(() => {
    const stack = []
    for (let q = ql() || qlParked(); q; q = q.previous) stack.unshift(q)
    return stack
  })
  const focusDrawer = (q) => {
    const n = q && q.node
    if (n) (n.children[0] || n).setFocus()
  }
  const quickLookFor = (to) => {
    if (qlBypass) {
      qlBypass = false
      return false
    }
    const s = settings.all()
    const path = String(to.path || '')
    // A title only in Seerr (/seerr/item/:mediatype/:id) opens in the drawer too. A book opened from
    // its series is never drawn there, and keeps the series for its page.
    const seerr = /^\/seerr\/item\/(tv|movie)\/(\d+)/.exec(path)
    if ((!seerr && path.indexOf('/details/') !== 0) || detailSettingsStyle(s) !== 'v8') return false
    if (/^\/(details|person|player|seerr\/item)/.test(routePath())) return false
    const id = seerr ? seerr[2] : to.params && to.params.id
    if (!id) return false
    setQl({ id, mt: seerr ? seerr[1] : '', server: to.data && to.data.server, autoPlay: Boolean(to.data && to.data.autoPlay), resume: to.data && to.data.resume, entry: current(), previous: untrack(ql) })
    return true
  }
  const closeQuickLook = () => {
    const q = untrack(ql)
    const back = (q && q.previous) || null
    setQl(back)
    if (back) focusDrawer(back)
    else focusActivePage()
  }
  // Open full page swaps the drawer for the title's page, and a season's page opens over the
  // drawer, which comes back with Back.
  const quickLookFullPage = (pick) => {
    if (!pick || !pick.id) return
    const q = untrack(ql)
    if (pick.replace && q) setQl(q.previous || null)
    qlBypass = true
    router.to(pick.seerr ? `/seerr/item/${pick.seerr.type}/${pick.seerr.id}` : `/details/${pick.id}`, q && q.server ? { server: q.server } : {})
  }
  const quickLookAfter = () => {
    const entry = current()
    const q = untrack(ql)
    const parked = untrack(qlParked)
    if (q && entry !== q.entry) {
      batch(() => {
        setQlParked(q)
        setQl(null)
      })
    } else if (!q && parked && entry === parked.entry) {
      batch(() => {
        setQl(parked)
        setQlParked(null)
      })
      // The title is already loaded, so nothing else gives the drawer its focus back.
      focusDrawer(parked)
    } else if (!q && parked && untrack(entries).indexOf(parked.entry) < 0) setQlParked(null)
  }

  setRouterHooks({
    async beforeEach(to) {
      const copy = await copyFor(to)
      if (copy !== true) return copy
      if (quickLookFor(to)) return false
      // Silo with requests off has nothing to discover, only its issues.
      if (to.path === '/seerr' && seerrState().issuesOnly) return '/seerr/requests'
    },
    afterEach(to) {
      quickLookAfter()
      if (to.path === '/home') {
        // The previous account's pages, kept alive in the back history, go once Home shows for the next.
        if (fresh) {
          fresh = false
          router.clearHistory()
        }
        app.maybePopup()
      }
    },
  })

  // The incomplete recordings service keeps in step with the plugin's ping, the Moonfin plugin
  // setting and the signed in user.
  createEffect(
    on([() => store.user, settings.all], () => {
      checkSeerr().then(() => configureIncomplete(untrack(() => store.user)))
    }),
  )
  const updateGate = createMemo(() => store.authenticated && settings.get('updateNotificationsEnabled') !== false)
  createEffect(on(updateGate, () => scheduleUpdateCheck(), { defer: true }))
  createEffect(
    on(
      () => shell.timesUp,
      (on) => {
        if (on) timesUpRef && timesUpRef.setFocus()
        else restoreFocus()
      },
      { defer: true },
    ),
  )
  createEffect(
    on(
      () => shell.offline,
      (on) => !on && restoreFocus(),
      { defer: true },
    ),
  )

  // What launch left out loads in the background once Home has shown, one at a time and only while the
  // remote has been still a moment. Compiling Details holds the main thread on webOS for a second or
  // two, which a key press would wait out.
  let keyAt = 0
  const preloadNext = (i = 0) => {
    if (i >= PRELOADS.length) return
    if (GATE_ROUTES.indexOf(routePath()) < 0 && Date.now() - keyAt > 1500) {
      PRELOADS[i]
        .preload()
        .catch((e) => console.warn('[app] preload', e))
        .then(() => setTimeout(() => preloadNext(i + 1), 50))
      return
    }
    setTimeout(() => preloadNext(i), 1000)
  }
  // Ahead of the focus manager, so the key that wakes the screensaver goes no further. While Time's
  // up shows, a page that opened under it may have taken focus, so it takes it back first.
  const onKey = (e) => {
    keyAt = Date.now()
    if (shell.timesUp && timesUpRef && !isInside(activeElement(), timesUpRef)) timesUpRef.setFocus()
    if (wake() || (shell.timesUp && SWALLOW[e.keyCode])) {
      e.preventDefault()
      e.stopPropagation()
    }
  }
  onMount(() => {
    window.addEventListener('keydown', onKey, true)
    onCleanup(startPointer())
    afterHomeReady().then(() => preloadNext())
    startIdle()
    startConnection()
    // A Smart Hub tile's title opens once someone is past the gates.
    startLifecycle(() => store.authenticated && !!store.user && !shell.timesUp && GATE_ROUTES.indexOf(routePath()) < 0)
    scheduleUpdateCheck()
    remoteControl.setAppControls({
      current: {
        wakeScreensaver: wake,
        notifyInteraction: wake,
        showMessage: (text, header) => app.showRemoteMessage(text, header),
        goHome: () => {
          if (!store.authenticated || shellBusy()) return
          store.navSection = 'home'
          router.to('/home')
        },
        // A phone's search: Search takes it from offerRemoteSearch, or hears it when already open.
        goToSearch: (search) => {
          wake()
          if (!store.authenticated || shellBusy()) return search.close()
          offerRemoteSearch(search)
          store.navSection = 'search'
          router.to('/search', { remote: true })
        },
        // shortcut: playing and queueing sent from another client do nothing. Wire these to the
        // player and audioPlayer to support remote play.
        playItems() {},
        queueItems() {},
      },
    })
    router.to('/')
  })
  onCleanup(() => window.removeEventListener('keydown', onKey, true))
  // webOS holds an app relaunched with handlesRelaunch in the background until it activates, and the
  // Xbox and Vega hosts send their remotes' keys and network changes through the same setup.
  // shortcut: a sign-in PIN isn't asked for again on relaunch. Add it with the PIN gate.
  onCleanup(
    setupPlatformLifecycle(() => {
      try {
        recheckAccess()
      } finally {
        activateApp()
      }
    }),
  )

  // What no page or nav handled. Back goes back, and asks to exit where there's nowhere to go.
  const onBack = () => {
    if (routePath() === '/home' || !router.back()) requestExit()
    return true
  }
  const keep = (name) => (n) => (refs[name] = n)
  return (
    <view
      width={1920}
      height={1080}
      onBack={onBack}
    >
      {props.children}
      <SeasonalTheme layer="particles" on={seasonalOn()} />
      <NavBar show={chrome()} hidden={!store.navVisible} />
      <SeasonalTheme layer="follower" on={seasonalOn()} />
      <view id="overNav" width={1920} height={1080} />
      {/* Quick Look's drawer. It holds focus while its title loads, so presses that land under the
          drawer stay in it, and Back closes it. */}
      <view>
        <For each={drawers()}>
          {(q) => (
            <view
              ref={(n) => {
                q.node = n
                if (untrack(ql) === q) n.setFocus()
              }}
              alpha={ql() === q ? 1 : 0}
              width={1920}
              height={1080}
              onUp={() => true}
              onDown={() => true}
              onLeft={() => true}
              onRight={() => true}
              onEnter={() => true}
              onBack={() => {
                closeQuickLook()
                return true
              }}
            >
              <Details
                id={q.id}
                mediatype={q.mt}
                server={q.server}
                quickLook
                parked={ql() !== q}
                autoPlay={q.autoPlay}
                resume={q.resume}
                onAutoPlayed={() => (q.autoPlay = false)}
                onQuickLookClose={closeQuickLook}
                onQuickLookFull={quickLookFullPage}
              />
            </view>
          )}
        </For>
      </view>
      <view>
        <Show when={overlay() === 'account'}>
          <AccountMenu ref={keep('account')} onAccountMenu={app.onAccountMenu} />
        </Show>
      </view>
      <view>
        <Show when={overlay() === 'avatar'}>
          <AvatarPicker ref={keep('avatar')} onClose={closeOverlay} />
        </Show>
      </view>
      <view>
        <Show when={overlay() === 'messages'}>
          <ServerMessages ref={keep('messages')} onClose={closeOverlay} />
        </Show>
      </view>
      <view>
        <Show when={overlay() === 'shuffle'}>
          <ShuffleOverlay
            ref={keep('shuffle')}
            onClose={(opened) => {
              // A card it opened took the viewer to a page that takes focus itself. The page under it
              // gives focus back to Surprise me when the viewer comes back to it.
              if (opened) {
                toNav = false
                if (navPage) navPage.navEntry = navEntry
              }
              closeOverlay()
            }}
          />
        </Show>
      </view>
      {/* Amazon's review presses Back until the launcher shows, so on Fire TV Back in the exit dialog
          exits. Everywhere else it cancels. */}
      <view
        onCaptureBack={() => {
          if (!isVega()) return false
          app.onDialog('exit')
          return true
        }}
      >
        <Show when={overlay() === 'exit'}>
          <Dialog
            ref={(n) => (exitRef = refs.exit = n)}
            variant="exit"
            title={$L('Exit Moonfin?')}
            message={$L('Are you sure you want to exit?')}
            buttons={[
              { id: 'cancel', label: $L('Cancel') },
              { id: 'exit', label: $L('Exit'), primary: true },
            ]}
            onDialog={app.onDialog}
          />
        </Show>
      </view>
      <view>
        <Show when={overlay() === 'update'}>
          <UpdateNotification ref={keep('update')} onUpdateClose={app.onUpdateClose} />
        </Show>
      </view>
      <ConnectionBanner show={shell.connection !== 'connected' && store.authenticated} />
      <view>
        <Show when={shell.timesUp}>
          <TimesUp ref={(n) => (timesUpRef = n)} onTimesUpSwitch={app.onTimesUpSwitch} />
        </Show>
      </view>
      <view>
        <Show when={shell.offline}>
          <NoConnection />
        </Show>
      </view>
      <ItemMenuHost />
      <MergedCopyPicker ref={(n) => (pickerRef = n)} />
      <Toast />
      <NotificationToast lane="streamNote" note={notes().streamNote} onNoteDone={app.onNoteDone} />
      <NotificationToast lane="remoteNote" note={notes().remoteNote} onNoteDone={app.onNoteDone} />
      <PointerRing />
      <view>
        <Show when={shell.saver || saverBuilt()}>
          <Screensaver visible={shell.saver} />
        </Show>
      </view>
    </view>
  )
}

export default function App() {
  useFocusManager(KEY_MAP)
  return (
    <HashRouter root={Shell}>
      <Route path="*all" component={PageStack} />
    </HashRouter>
  )
}
