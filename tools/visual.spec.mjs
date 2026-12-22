import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

async function prepareSnapshotPage(page) {
  await page.addInitScript(() => {
    window.__moonfinSeasonal = { seed: 42, at: 2 }
  })
  await page.goto('/')
  await page.waitForFunction(() => !!window.__moonfin)
  const session = JSON.parse(await readFile(join(homedir(), '.moonfin-visual/session.json'), 'utf8'))
  await page.evaluate(async ({ server, result }) => {
    const { auth } = window.__moonfin
    await auth.startedRestore()
    await auth.finishSignIn(server, result)
  }, session)
  await page.clock.setFixedTime(new Date(2026, 11, 22, 20, 0))
  await page.reload()
  await page.evaluate(async () => (await import('/src/utils/homeReady.js')).afterHomeReady())
  await page.waitForFunction(() => {
    const app = window.__moonfin
    return app?.getStore().authenticated && app.activeElement() && app.router.currentRoute?.path === '/home'
  })
  await page.waitForLoadState('networkidle')
}

const focusState = (page) => page.evaluate(() => {
  const active = window.__moonfin.activeElement()
  if (!active) return null
  const ids = window.__moonfin.__visualFocusIds || (window.__moonfin.__visualFocusIds = new WeakMap())
  if (!ids.has(active)) ids.set(active, ++window.__moonfin.__visualFocusSequence || (window.__moonfin.__visualFocusSequence = 1))
  const lng = active.lng
  const transform = lng && lng.globalTransform
  if (!transform) return { id: ids.get(active), rect: null }
  return {
    id: ids.get(active),
    rect: {
      x: transform.tx,
      y: transform.ty,
      width: lng.w * transform.ta,
      height: lng.h * transform.td
    }
  }
})

async function expectVisibleFocus(page) {
  const focus = await focusState(page)
  expect(focus, 'the screen should have an active focus target').not.toBeNull()
  expect(focus.rect, 'the focused control should have visible bounds').not.toBeNull()
  expect(focus.rect.width).toBeGreaterThan(0)
  expect(focus.rect.height).toBeGreaterThan(0)
  expect(focus.rect.x).toBeGreaterThanOrEqual(-1)
  expect(focus.rect.y).toBeGreaterThanOrEqual(-1)
  expect(focus.rect.x + focus.rect.width).toBeLessThanOrEqual(1921)
  expect(focus.rect.y + focus.rect.height).toBeLessThanOrEqual(1081)
  return focus
}

async function expectFocusMove(page, key) {
  const before = await expectVisibleFocus(page)
  await page.keyboard.press(key)
  await expect.poll(async () => (await focusState(page))?.id).not.toBe(before.id)
  return expectVisibleFocus(page)
}

async function captureState(page, name) {
  await page.waitForLoadState('networkidle')
  let previous
  await expect.poll(async () => {
    const current = await page.screenshot()
    const stable = previous && current.equals(previous)
    previous = current
    return stable
  }, { intervals: [1000], timeout: 10000 }).toBe(true)
  await expectVisibleFocus(page)
  await expect(page).toHaveScreenshot(name, { timeout: 20000 })
}

test('signed-in Home and Details with SolidTV preferences', async ({ page }) => {
  await prepareSnapshotPage(page)
  // The original Home reference predates the first card acquiring focus.
  await captureState(page, 'home-focused.png')
  const movie = await page.evaluate(async () => {
    const { api } = await import('/src/services/jellyfinApi.js')
    const { Items } = await api.getItems({
      Recursive: true, IncludeItemTypes: 'Movie', SortBy: 'SortName', SortOrder: 'Ascending', Limit: 1
    })
    if (!Items.length) throw new Error('Nouveau needs a movie in the snapshots library')
    return Items[0].Id
  })
  const artwork = page.waitForResponse(response =>
    response.ok() && response.url().toLowerCase().includes(`/items/${movie.toLowerCase()}/images/`))
  await page.evaluate(id => window.__moonfin.router.to(`/details/${id}`), movie)
  await artwork
  await page.waitForFunction(() => {
    const app = window.__moonfin
    return app.router.currentRoute?.pattern === '/details/:id' && !!app.activeElement()
  })
  await page.waitForLoadState('networkidle')
  // Canvas artwork can fade in after the network goes idle.
  let previous
  await expect.poll(async () => {
    const current = await page.screenshot()
    const stable = previous && current.equals(previous)
    previous = current
    return stable
  }, { intervals: [1000], timeout: 10000 }).toBe(true)
  await expect(page).toHaveScreenshot('nouveau.png', { timeout: 10000 })
})

test('C01 captures screen states and navigation behavior', async ({ page }) => {
  test.setTimeout(120000)
  await prepareSnapshotPage(page)

  const picks = await page.evaluate(async () => {
    const { api } = await import('/src/services/jellyfinApi.js')
    const { Items: libraries = [] } = await api.getLibraries()
    const library = libraries.find(item => item.CollectionType === 'movies')
      || libraries.find(item => item.CollectionType === 'tvshows')
    if (!library) throw new Error('C01 Modern Library needs a visible Jellyfin library')

    const { Items: candidates = [] } = await api.getItems({
      Recursive: true, IncludeItemTypes: 'Series', SortBy: 'SortName', SortOrder: 'Ascending',
      Limit: 20, Fields: 'PrimaryImageAspectRatio,Overview,ImageTags'
    })
    let selection = null
    for (const series of candidates) {
      const { Items: episodes = [] } = await api.getEpisodes(series.Id)
      if (episodes.length) {
        selection = { seriesId: series.Id, episodeId: episodes[0].Id }
        break
      }
    }
    if (!selection) throw new Error('C01 series and episode Details need a Series with an episode')
    return {
      library: { Id: library.Id, Name: library.Name, CollectionType: library.CollectionType },
      ...selection
    }
  })

  const routeTo = (path, data) => page.evaluate(
    ({ path, data }) => window.__moonfin.router.to(path, data),
    { path, data }
  )
  const waitForRoute = (pattern, id) => page.waitForFunction(
    ({ pattern, id }) => {
      const route = window.__moonfin.router.currentRoute
      return route?.pattern === pattern && (id === undefined || route.path === pattern.replace(':id', id))
    },
    { pattern, id }
  )

  const homeFocus = await expectVisibleFocus(page)
  await routeTo(`/library/${picks.library.Id}`, { library: picks.library })
  await waitForRoute('/library/:id', picks.library.Id)
  await captureState(page, 'library-modern.png')
  const libraryFocus = await focusState(page)

  await routeTo(`/details/${picks.seriesId}`)
  await waitForRoute('/details/:id', picks.seriesId)
  await captureState(page, 'details-series.png')
  const seriesFocus = await focusState(page)

  await routeTo(`/details/${picks.episodeId}`)
  await waitForRoute('/details/:id', picks.episodeId)
  await captureState(page, 'details-episode.png')
  await page.keyboard.press('Escape')
  await waitForRoute('/details/:id', picks.seriesId)
  await expect.poll(async () => (await focusState(page))?.id).toBe(seriesFocus.id)
  await page.keyboard.press('Escape')
  await waitForRoute('/library/:id', picks.library.Id)
  await expect.poll(async () => (await focusState(page))?.id).toBe(libraryFocus.id)
  await page.keyboard.press('Escape')
  await waitForRoute('/home')
  await expect.poll(async () => (await focusState(page))?.id).toBe(homeFocus.id)

  await routeTo('/settings')
  await waitForRoute('/settings')
  const settingsPill = await expectVisibleFocus(page)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => (await focusState(page))?.id).not.toBe(settingsPill.id)
  await captureState(page, 'settings-appearance.png')

  await routeTo('/search')
  await waitForRoute('/search')
  await expect.poll(async () => (await focusState(page))?.rect?.width).toBe(656)
  const searchField = await expectVisibleFocus(page)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await focusState(page))?.id).not.toBe(searchField.id)
  await captureState(page, 'search-keyboard-docked.png')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await focusState(page))?.id).toBe(searchField.id)
  await expectVisibleFocus(page)

  await routeTo('/calendar')
  await waitForRoute('/calendar')
  await captureState(page, 'calendar-agenda.png')

  await page.evaluate(async () => {
    const { all } = await import('/src/state/settings.js')
    const { saveToStorage } = await import('/src/services/storage.js')
    await saveToStorage('settings', { ...all(), seasonalTheme: 'none' })
  })
  await page.reload()
  await page.evaluate(async () => (await import('/src/utils/homeReady.js')).afterHomeReady())
  await page.waitForFunction(() => {
    const app = window.__moonfin
    return app?.getStore().authenticated && app.activeElement() && app.router.currentRoute?.path === '/home'
  })
  expect(await page.evaluate(async () => (await import('/src/state/settings.js')).get('seasonalTheme'))).toBe('none')
  await captureState(page, 'home-no-snow.png')
})
