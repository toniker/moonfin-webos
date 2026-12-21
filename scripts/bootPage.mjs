// The earlier Moonfin TV app's in-app updates kept a downloaded release in IndexedDB, up to 16.5 MB
// of webOS's 21 MB. This package never boots it, so the stored copy and its keys go. The update
// loader in scripts/ota keeps its releases under other names.
const DROP_OTA = `<script>try{if(localStorage.getItem('moonfin_ota_installed')!==null){indexedDB.deleteDatabase('moonfin_ota');['moonfin_ota_ready','moonfin_ota_pending','moonfin_ota_bad','moonfin_ota_installed'].forEach(function(k){localStorage.removeItem(k)})}}catch(e){}</script>`

// Every script tag in a build's body, in the order they have to run.
const scriptTags = (html) => {
  const body = html.slice(html.indexOf('<div id="app"></div>'))
  const tags = body.match(/<script\b[^>]*>[\s\S]*?<\/script>/g) || []
  if (!tags.some((t) => /vite-legacy-entry/.test(t))) throw new Error(`webOS index.html has no SystemJS entry`)
  return tags.map((t) => t.replace(/ (crossorigin|nomodule)(="[^"]*")?/g, '')).join('')
}

export const bootTags = (html) => ({ modern: scriptTags(html) })

export const combine = (html, boot = '') => {
  const start = html.indexOf('<div id="app"></div>')
  const end = html.lastIndexOf('</body>')
  if (start < 0 || end < start || !html.includes('<head>')) throw new Error('Invalid webOS boot page')
  const head = html.slice(0, start).replace('<head>', '<head>' + DROP_OTA)
  return `${head}<div id="app"></div>\n    ${boot || scriptTags(html)}\n  ${html.slice(end)}`
}
