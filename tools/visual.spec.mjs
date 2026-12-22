import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

// SolidTV screen preferences, excluding account and server data.
const profile = {
  theme: 'dark', oledMode: 'subtle', focusBorderColor: '#ffffff', performanceMode: 'high',
  seasonalTheme: 'snow', seasonalDensity: 'light', showClock: true, keyboardStyle: 'docked',
  homeRowsStyle: 'v2', homeBackdropStyle: 'fullScreen', homeRowOverlay: false,
  mergeContinueWatchingNextUp: false, hideWatchedInRecentRows: true, hideHomeMediaDescription: true,
  collectionsRowSortBy: 'SortName', modernCardsOnMyMediaRow: true, homeRowsShowRatingBadges: false,
  featuredBarStyle: 'off', featuredTrailerPreview: true, featuredTrailerMuted: false,
  mediaBarMdblistEnabled: true, autoAdvanceInterval: 8, showRatingBadges: true,
  mdblistRatingSources: ['tomatoes', 'imdb', 'tmdb', 'letterboxd'],
  libraryStyle: 'modern', hideBackdropsInLibraries: true, useSeriesThumbnails: true,
  detailScreenStyle: 'v4', backdropBlurDetail: 20, detailsBackdropShuffle: true,
  showCastButton: false, detailShowTechnicalDetails: true, personalRatingStyle: 'thumbs',
  calendarStyle: 'agenda', seerrBadgeStyle: 'badge',
  audioLanguage: 'eng', subtitleLanguage: 'eng', subtitleMode: 'always',
  preferSdhSubtitles: true, preferTextSubtitles: true, maxVideoResolution: 'res2160p',
  showChapterMarkers: true, cinemaModeEnabled: true, cinemaModeSkipEnabled: true,
  nextUpBehavior: 'minimal', nextUpTimeout: 10, skipForwardLength: 25000,
  hdrControlsDimming: 20, playbackTimeAboveRight: 'timeRemaining',
  playbackTimeBelowCenter: 'endsAt', replaceSkipOutroWithNextUp: true
}

test('signed-in Home and Details with SolidTV preferences', async ({ page }) => {
  await page.addInitScript(() => {
    window.__moonfinSeasonal = { seed: 42, at: 2 }
  })
  await page.goto('/')
  await page.waitForFunction(() => !!window.__moonfin)
  const session = JSON.parse(await readFile(join(homedir(), '.moonfin-visual/session.json'), 'utf8'))
  await page.evaluate(async ({ session: { server, result }, profile }) => {
    const { auth } = window.__moonfin
    await auth.startedRestore()
    await auth.finishSignIn(server, result)
    const { markComplete } = await import('/src/utils/setupWizardGate.js')
    const { getActiveServer } = await import('/src/services/multiServerManager.js')
    await markComplete((await getActiveServer()).id, server, result.User.Id)
    const { saveToStorage } = await import('/src/services/storage.js')
    const { all } = await import('/src/state/settings.js')
    const enabled = ['resume', 'nextup', 'latest-media']
    const rows = all().homeRows
    const homeRows = [...enabled.map(id => rows.find(row => row.id === id)),
      ...rows.filter(row => !enabled.includes(row.id))]
      .map((row, order) => ({ ...row, order, enabled: order < enabled.length }))
    await saveToStorage('settings', { ...all(), ...profile, homeRows })
  }, { session, profile })
  await page.clock.setFixedTime(new Date(2026, 11, 22, 20, 0))
  await page.reload()
  await page.evaluate(async () => (await import('/src/utils/homeReady.js')).afterHomeReady())
  await page.waitForFunction(() => {
    const app = window.__moonfin
    return app?.getStore().authenticated && app.activeElement() && app.router.currentRoute?.path === '/home'
  })
  await page.waitForLoadState('networkidle')
  await expect(page).toHaveScreenshot('home.png', { timeout: 10000 })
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
