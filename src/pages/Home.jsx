import $L from '../services/i18n.js'
import { Show, createEffect, createMemo, createSignal, on, onCleanup, onMount, untrack } from 'solid-js'
import { getRenderer } from '@solidtv/solid'
import StackBackdrop from '../ui/components/home/StackBackdrop.jsx'
import HomeRows from '../ui/components/home/HomeRows.jsx'
import HomeSkeleton, { skeletonBoxes } from '../ui/components/home/HomeSkeleton.jsx'
import { HOME_ROW_TYPES, fixedHomeSections, homeRuntimeSettings } from '../ui/components/home/homeRuntime.js'
import { homeLook, placeholderCard } from '../ui/components/home/look.js'
import { onScreen } from '../ui/components/home/onScreen.js'
import { backdropFor, createBackdropFocus, createRowLooks, createRowPreview, shapeRows } from '../ui/components/home/rowStack.js'
import { uiFont } from '../ui/text.js'
import { forgetSharedReads, homeRowsKey, loadHomeSection, noteHomeRows, pageRow, parseHiddenMap, placeholderRow, planHomeRows, readHomeSection, serverLibraries, withHiddenLists } from '../state/homeRows.js'
import * as cache from '../state/browseCache.js'
import * as storage from '../services/storage.js'
import * as userDataSync from '../services/userDataSync.js'
import { playRoute, routeForItem, routeForLibrary } from '../state/libraryRoutes.js'
import { menuOptions } from '../ui/components/modals/menuHold.js'
import { getStore } from '../state/store.js'
import * as settings from '../state/settings.js'
import { playThemeMusic, releaseThemeMusic } from '../state/themeMusic.js'
import { shellApp } from '../state/shell/shellState.js'
import { getApiKey, getServerUrl, getUserId } from '../services/jellyfinApi.js'
import { markHomeReady } from '../utils/homeReady.js'
import { isSiloServer } from '../utils/siloUrls.js'
import { router } from '../app/router.js'
import { focusNav } from '../app/focus.js'
import { afterDraw } from '../ui/afterDraw.js'

cache.setCacheStorage(storage)

// What refreshVolatileData and refreshRecentRows read again.
const VOLATILE = { resume: true, nextup: true }
const RECENT = { 'latest-media': true }
// The rows a reread may empty. Their failed reads come back as null, while the other loaders turn a
// failure into an empty list, so those keep their cards when a reread comes back empty.
const CLEARABLE = { resume: true, nextup: true }
const HIDE_REREAD = VOLATILE
const LOAD_FRESH_MS = 10000
const SETTINGS_DEBOUNCE_MS = 400

// Whether a row read again holds what it held. Functions (a row's readHead) don't count.
const sameRow = (a, b) => {
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch (e) {
    return false
  }
}

export default function Home(props) {
  const store = getStore()
  const page = props.page
  const [rows, setRows] = createSignal([])
  const [loading, setLoading] = createSignal(true)
  const [backItem, setBackItem] = createSignal(null)
  let root
  let list
  let slots = []
  let ctx = null
  let gen = 0
  // Counts load() runs, and only the latest one ends loading.
  let loadRun = 0
  // From a load's start until its rows are in.
  let starting = false
  let rowsKey
  let paging = {}
  let touched = false
  let stale = false
  const active = () => (page ? page.active() : true)

  const whenDrawn = page ? page.whenDrawn : createMemo
  const s = whenDrawn(() => settings.all())
  const homeSettings = whenDrawn(() => homeRuntimeSettings(s()))
  const look = whenDrawn(() => homeLook(homeSettings()))
  const rowTypes = createMemo(() => HOME_ROW_TYPES)
  const rowLooks = createRowLooks(look)
  // The rows' node, so focus can follow its row when rows refresh.
  const shaped = whenDrawn(() => shapeRows(rows(), homeSettings(), rowTypes(), rowLooks()))
  const band = { y: 42, h: 1038, padTop: 0, pin: 0 }
  const firstMargin = 40
  const rowPreview = createRowPreview(() => active())
  const { previewKey, cardHole } = rowPreview
  const showRows = () => !loading() && shaped().length > 0
  const empty = () => !loading() && !rows().length
  const skeleton = createMemo(() => {
    if (!loading()) return null
    const L = look()
    const card = placeholderCard(L, homeSettings(), 'portrait')
    return skeletonBoxes({ style: L.style, top: L.left ? 0 : 130, inset: L.inset, cardW: card.w, cardH: card.h, spacing: L.spacing, carousel: false })
  })
  const backdrop = () => backdropFor(backItem(), { enabled: true })

  const owner = () => ({ serverUrl: getServerUrl(), userId: getUserId() })
  const loadedRows = () => {
    const out = []
    slots.forEach((slot) => slot.loaded && slot.rows.forEach((r) => out.push(r)))
    return out
  }
  // Every loader writes Home's rows to the memory cache, and the stored copy follows.
  const remember = () => {
    cache.memoryCache.rowData = loadedRows()
    cache.memoryCache.timestamp = Date.now()
    cache.saveBrowseCache(cache.memoryCache.rowData, cache.memoryCache.libraries || [], null, owner())
  }

  const focusZone = () => list && list.setFocus()

  // Lays the watched state and progress heard since the rows were read, from the server's
  // UserDataChanged or a mark watched on another page, over a slot's cards.
  const withUserData = (slot) => {
    let moved = false
    const next = slot.rows.map((r) => {
      const items = r.items && userDataSync.applyAll(r.items)
      if (items === r.items) return r
      moved = true
      return { ...r, items }
    })
    if (moved) slot.rows = next
    return moved
  }
  // What a read brings back is the server's newest, so it replaces what was heard before it. The rows
  // it came with are about to be published, so Home's own listener stays out of it.
  let recording = false
  const heardFromServer = (rows) => {
    recording = true
    try {
      userDataSync.recordFromServer([].concat(...rows.map((r) => r.items || [])))
    } finally {
      recording = false
    }
  }
  // Only the warm copy follows, since the stored copy and its age are left to the server reads.
  const offUserData = userDataSync.subscribe(() => {
    if (recording || !slots.some((slot) => slot.loaded && withUserData(slot))) return
    publish()
    cache.memoryCache.rowData = loadedRows()
  })
  // Each section holds its place with a title over placeholders until its rows arrive.
  const publish = () => {
    const before = list && rows()[list.cur()]
    const out = []
    // Two rows under one key would make the rows list hand each its props in turn without end, so
    // a repeat (the same server saved twice) is left out.
    const seen = {}
    const add = (r) => {
      if (seen[r.key]) return
      seen[r.key] = true
      out.push(r)
    }
    slots.forEach((slot) => {
      if (slot.loaded) {
        withUserData(slot)
        slot.rows.forEach(add)
      } else if (!cache.isEmptySection(slot.section.id)) add(slot.placeholder)
    })
    setRows(out)
    // Focus follows its row as others land above it, but stays on the first row until the viewer moves.
    if (list && before && touched) {
      const at = out.findIndex((r) => r.key === before.key)
      if (at >= 0 && at !== list.cur()) list.focusRow(at)
    } else if (list && !touched && list.focused()) {
      const first = out.findIndex((r) => !r.isPlaceholder)
      if (first >= 0 && first < list.cur()) list.focusRow(first)
    }
  }
  // Each section fills its own slot as it arrives, so a slow one only holds up its own rows.
  const loadSlots = (due, g) =>
    Promise.all(
      due.map((slot) => {
        slot.started = true
        return loadHomeSection(slot.section, ctx).then((got) => {
          if (g !== gen) return
          heardFromServer(got)
          slot.loaded = true
          slot.rows = got.map((r) => ({ ...r, _section: slot.section.id }))
          if (slot.rows.length) noteHomeRows(slot.section.id, slot.rows, settings.all())
          cache.settleSections([slot.section.id], slot.rows)
          publish()
          remember()
          // A hide while this was loading reads it again, so a card it took in before the hide goes.
          if (slot.rereadAfterLoad) {
            slot.rereadAfterLoad = false
            reloadSections({ [slot.section.id]: true })
          }
        })
      }),
    )
  const restore = (rowData) => {
    slots.forEach((slot) => {
      slot.started = true
      slot.loaded = true
      slot.rows = (rowData || []).filter((r) => r._section === slot.section.id)
      if (slot.rows.length) noteHomeRows(slot.section.id, slot.rows, settings.all())
    })
    publish()
  }

  let loadFetchedVolatile = 0
  const loadRows = async () => {
    const g = ++gen
    rowsKey = homeRowsKey()
    const fixedSettings = homeRuntimeSettings(settings.all())
    const plan = planHomeRows(serverLibraries() || store.libraries || [], fixedSettings)
    ctx = plan.ctx
    paging = {}
    const sections = fixedHomeSections(plan.sections)
    slots = sections.map((section) => ({ section, rows: [], started: false, loaded: false, placeholder: placeholderRow(section, ctx) }))
    const st = fixedSettings
    const key = cache.rowConfigKey(st)
    const mem = cache.memoryCache
    if (!cache.hasDynamicRowConfig(st)) {
      if (mem.rowConfigKey === key && mem.rowData && mem.libraries && cache.isCacheValid(mem.timestamp, cache.CACHE_TTL_VOLATILE)) {
        restore(mem.rowData)
        return { g }
      }
      // Silo's artwork is signed and only known once its item is read in this session, so stored
      // rows would come back without pictures.
      const { serverUrl, userId } = owner()
      const stored = isSiloServer(serverUrl) ? null : await cache.loadBrowseCache(serverUrl, userId)
      if (g !== gen) return { g }
      const valid =
        stored &&
        (stored.rowConfigKey || 'per-library') === key &&
        cache.isCacheValid(stored.timestamp, cache.CACHE_TTL_LIBRARIES) &&
        Array.isArray(stored.libraries) &&
        stored.libraries.length > 0
      if (valid) {
        restore(stored.rowData)
        mem.libraries = stored.libraries
        mem.rowData = loadedRows()
        mem.timestamp = stored.timestamp
        // Rows stored before the recent rows had an age of their own go by when they were written.
        mem.recentAt = stored.recentAt || stored.timestamp
        mem.rowConfigKey = key
        return {
          g,
          after: () => {
            if (!cache.isCacheValid(mem.recentAt, cache.CACHE_TTL_LIBRARIES)) refreshRecentRows()
            if (!cache.isCacheValid(stored.timestamp, cache.CACHE_TTL_VOLATILE)) {
              refreshVolatileData(true)
              loadFetchedVolatile = Date.now()
            }
          },
        }
      }
    }
    mem.rowConfigKey = key
    mem.libraries = serverLibraries() || store.libraries || []
    const storedRows = mem.emptySectionsSeeded ? null : cache.loadBrowseCache(owner().serverUrl, owner().userId)
    const reading = loadSlots(slots, g)
    if (storedRows) cache.seedEmptySections(slots.map((slot) => slot.section.id), await storedRows)
    if (g !== gen) return { g }
    publish()
    await reading
    if (g !== gen) return { g }
    mem.recentAt = Date.now()
    loadFetchedVolatile = Date.now()
    return { g }
  }

  const load = async () => {
    const run = ++loadRun
    starting = true
    setLoading(true)
    // Signing in as someone else throws the rows away. An ordinary load keeps them.
    const who = `${getApiKey()}:${getUserId()}`
    if (cache.memoryCache.owner !== who) {
      cache.clearMemoryCache()
      cache.resetEmptySections()
      cache.memoryCache.owner = who
    }
    try {
      const got = await loadRows()
      if (got.g !== gen) return
      if (got.after) got.after()
    } catch (e) {
      console.warn('[home] load failed', e)
    }
    if (run !== loadRun) return
    starting = false
    setLoading(false)
    markHomeReady()
    if (active()) setTimeout(() => !(shellApp() && shellApp().overlay) && focusZone(), 0)
  }

  const applySettings = (now) => {
    const rowsChanged = homeRowsKey() !== rowsKey
    if (!rowsChanged) return
    // A hidden Home would build rows nobody sees, so it waits to be shown.
    if (!now && !onScreen(root)) {
      stale = true
      return
    }
    stale = false
    if (rowsChanged && (loading() || starting)) {
      load()
      return
    }
    if (rowsChanged) loadRows().then((got) => got.after && got.g === gen && got.after())
  }

  // Continue Watching and Next Up read again as Home shows (refreshVolatileData), and the
  // recent rows once they're older than the stored copy may be (refreshRecentRows). A failed read
  // leaves the rows as they were.
  let lastVolatile = 0
  let lastRecent = 0
  let hides = 0
  const reloadSections = (pick) => {
    slots.forEach((slot) => {
      if (slot.started && !slot.loaded && pick[slot.section.id]) slot.rereadAfterLoad = true
    })
    const due = slots.filter((slot) => slot.loaded && pick[slot.section.id])
    if (!due.length) return Promise.resolve(false)
    const g = gen
    forgetSharedReads(ctx)
    // A row keeps the newest read that came back, so an older one still waiting on another row (from
    // before a hide, say) can't put its cards back, and a newer one that failed doesn't drop it.
    const reads = due.map((slot) => ({ slot, read: (slot.reads = (slot.reads || 0) + 1) }))
    // Each row goes up as its read lands, so a slow read doesn't hold a hidden card on another row.
    const apply = (slot, read, got) => {
      // A failed read keeps its rows, and an empty one clears only a CLEARABLE row (the last Continue
      // Watching card finished, say).
      if (g !== gen || !got || read < (slot.applied || 0)) return
      slot.applied = read
      if (!CLEARABLE[slot.section.id] && !got.length) return
      heardFromServer(got)
      // A row that reads back as it was keeps its object, so Back from Details doesn't build its
      // cards again (on webOS that held the keys a few hundred ms after every Back).
      const next = got.map((r) => {
        const fresh = { ...r, _section: slot.section.id }
        const old = slot.rows.find((o) => o.key === fresh.key)
        return old && sameRow(old, fresh) ? old : fresh
      })
      if (next.length === slot.rows.length && next.every((r, i) => r === slot.rows[i])) return
      slot.rows = next
      if (slot.rows.length) noteHomeRows(slot.section.id, slot.rows, settings.all())
      cache.settleSections([slot.section.id], slot.rows)
      publish()
      remember()
    }
    return Promise.all(reads.map(({ slot, read }) => readHomeSection(slot.section, ctx).then((got) => apply(slot, read, got)))).then(
      () => g === gen
    )
  }
  const refreshRecentRows = () => {
    if (Date.now() - lastRecent < cache.VOLATILE_REFRESH_COOLDOWN_MS) return
    lastRecent = Date.now()
    reloadSections(RECENT).then((done) => {
      if (!done) return
      cache.memoryCache.recentAt = Date.now()
      remember()
    })
  }
  // Set when the player closes, so the rows read again even right after a load.
  let afterPlayback = false
  const refreshVolatileData = (force = false) => {
    if (!afterPlayback && Date.now() - loadFetchedVolatile < LOAD_FRESH_MS) return
    if (cache.memoryCache.recentAt && !cache.isCacheValid(cache.memoryCache.recentAt, cache.CACHE_TTL_LIBRARIES)) refreshRecentRows()
    if (!force && Date.now() - lastVolatile < cache.VOLATILE_REFRESH_COOLDOWN_MS) return
    afterPlayback = false
    lastVolatile = Date.now()
    reloadSections(VOLATILE)
  }

  // A row near its last cards reads a longer head and adds what's new to its end (utils/rowPaging.js).
  const onRowLoadMore = (key) => {
    const slot = slots.find((sl) => sl.rows.some((r) => r.key === key))
    const r = slot && slot.rows.find((x) => x.key === key)
    if (!r || !r.hasMore || typeof r.readHead !== 'function' || paging[key]) return
    const mine = paging
    mine[key] = true
    pageRow(r)
      .then((next) => {
        delete mine[key]
        const at = slot.rows.indexOf(r)
        if (at < 0) return
        slot.rows = slot.rows.slice()
        slot.rows[at] = { ...next, _section: slot.section.id }
        publish()
        // The warm cache holds the row too, so coming back to Home keeps the cards paged in.
        cache.memoryCache.rowData = loadedRows()
      })
      .catch((e) => {
        // The row keeps its hasMore, so the next focus near the end tries again.
        delete mine[key]
        console.warn('[home] more of', key, 'failed', e)
      })
  }

  // Coming back to Home catches the rows up.
  let catchUp = null
  createEffect(
    on(active, (now, was) => {
      if (!now || was === undefined) return
      store.navSection = 'home'
      if (stale) applySettings(true)
      // The catch-up reads go out once Home has drawn again.
      if (catchUp) catchUp()
      catchUp = afterDraw(getRenderer(), () => {
        catchUp = null
        if (!untrack(active)) return
        refreshVolatileData(true)
      })
    }),
  )
  // Theme Music on Home Rows plays the settled title's song and gives way to a card preview with sound.
  const themeOwner = {}
  createEffect(() => {
    const it = backItem()
    const st = s()
    const shouldPlay = active() && !(previewKey() && st.previewAudioEnabled) && st.themeMusicEnabled && st.themeMusicOnHomeRows
    untrack(() => (shouldPlay && it ? playThemeMusic(themeOwner, it) : releaseThemeMusic(themeOwner)))
  })
  onCleanup(() => releaseThemeMusic(themeOwner))
  // The server profile lands a moment after sign-in, and Settings changes rows while Home waits behind it.
  let settingsTimer = null
  createEffect(
    on(
      settings.all,
      () => {
        clearTimeout(settingsTimer)
        settingsTimer = setTimeout(() => applySettings(false), SETTINGS_DEBOUNCE_MS)
      },
      { defer: true },
    ),
  )
  // Opening the app again resumes it where it was left, often on Home, so coming back to the app
  // catches the rows up the same way.
  const offVisible = cache.watchAppVisible((hidden) => {
    if (!hidden) refreshVolatileData()
  })
  const offRefresh = cache.onBrowseRefresh((detail) => {
    // A card hidden from Continue Watching or Next Up comes off Home right away. The rows read again
    // in place with this device's hidden lists, rather than Home building again, so focus stays put.
    if (detail.continueWatching) {
      // Another row setting waiting out the debounce still builds the rows again.
      if (!ctx || withHiddenLists(rowsKey) !== homeRowsKey()) return
      ctx.hiddenCW = parseHiddenMap(settings.get('hiddenContinueWatchingItems'))
      ctx.hiddenNU = parseHiddenMap(settings.get('hiddenNextUpSeries'))
      rowsKey = homeRowsKey()
      // Taken now, so a setting that syncs in during the read doesn't label rows it didn't build, and
      // only the latest hide labels them.
      const configKey = cache.rowConfigKey(homeRuntimeSettings(settings.all()))
      const hide = ++hides
      reloadSections(HIDE_REREAD).then((done) => {
        if (!done || hide !== hides) return
        // The rows kept now answer to the new lists.
        cache.memoryCache.rowConfigKey = configKey
        remember()
      })
      return
    }
    if (detail.played) afterPlayback = true
    cache.clearMemoryCache()
    if (detail.libraries) cache.clearBrowseCache().then(load)
  })
  onCleanup(() => {
    offUserData()
    gen++
    clearTimeout(settingsTimer)
    if (catchUp) catchUp()
    offVisible()
    offRefresh()
    cache.cancelPendingCacheSave()
  })

  onMount(() => {
    store.navSection = 'home'
    load()
  })

  const backdropFocus = createBackdropFocus(setBackItem)
  const onRowFocus = (card) => backdropFocus(card.raw, false, null)
  // Recently Added opens its library; other fixed rows have no See All destination.
  const onRowSeeAll = (row) => {
    if (row.isLatestRow && row.library) {
      store.navSection = row.library.Id
      router.to(routeForLibrary(row.library), { library: row.library })
    }
  }
  const onRowSelect = (card, rowKey) => {
    rowPreview.stop('select')
    const it = card.raw || {}
    // Continue Watching and Next Up play straight from their cards when Default Action is Play.
    const [path, data] = menuOptions(rowKey).playImmediately ? playRoute(it) : routeForItem(it)
    router.to(path, data)
  }

  return (
    <view
      ref={root}
      width={1920}
      height={1080}
      forwardFocus={() => {
        focusZone()
        return true
      }}
      onUp={() => (focusNav(), true)}
      // Left from a row's first card reaches the sidebar.
      onLeft={() => {
        if (look().left) focusNav()
        return true
      }}
      // Back below the top row returns the list to it rather than leaving, so the exit prompt only
      // shows from the top of the screen. Anything else goes on to App, which asks to exit.
      onBack={() => {
        if (list && list.cur() > 0) {
          list.focusRow(0)
          return true
        }
        return false
      }}
    >
      <StackBackdrop
        url={backdrop()}
        s={homeSettings()}
        look={look()}
        hole={cardHole()}
      />
      <view>
        <Show when={showRows()}>
          <HomeRows
            ref={(n) => (list = n)}
            rows={shaped()}
            look={look()}
            band={band}
            firstMargin={firstMargin}
            preview={previewKey()}
            onRowFocus={onRowFocus}
            onRowSelect={onRowSelect}
            onRowSeeAll={onRowSeeAll}
            onRowLoadMore={onRowLoadMore}
            onCardPreview={rowPreview.onCardPreview}
            onRowsNear={() => (touched = true)}
          />
        </Show>
      </view>
      <view>
        <Show when={skeleton()}>
          <HomeSkeleton layout={skeleton()} ink={look().skeleton} still={look().tier === 'low'} inset={look().inset} panelW={look().viewW - look().pad * 2} />
        </Show>
      </view>
      <view>
        <Show when={empty()}>
          <text
            x={look().clipX + look().viewW / 2}
            y={(look().left ? 42 : 130) + 150}
            mountX={0.5}
            mountY={0.5}
            fontFamily={uiFont()}
            fontSize={32}
            color={look().overview}
          >
            {$L('No content found')}
          </text>
        </Show>
      </view>
      <view>
      </view>
    </view>
  )
}
