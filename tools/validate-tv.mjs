// Run from the repo root. Only installs the side-by-side test ID.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const [host = process.env.TV_IP, label = 'latest'] = process.argv.slice(2)
assert(/^[\w.-]+$/.test(host || '') && /^[\w-]+$/.test(label), 'Expected TV host and optional report name')
const run = (cmd, args, opts) => execFileSync(cmd, args, { timeout: 90000, encoding: 'utf8', ...opts })
const dir = 'out/probe'
mkdirSync(dir, { recursive: true })
const system = JSON.parse(run('tools/tv-probe.sh', ['root@' + host]))
assert.match(system.model, /OLED\d+C5/)
const id = 'org.moonfin.solidtv'
const manifest = JSON.parse(readFileSync('out/webos-test/appinfo.json'))
assert.equal(manifest.id, id)
const ipk = 'out/' + id + '_' + manifest.version + '_all.ipk'

const ssh = (command, input) =>
  run(
    'ssh',
    [
      '-o',
      'BatchMode=yes',
      '-o',
      'ConnectTimeout=6',
      ...(process.platform === 'darwin' ? ['-o', 'UseKeychain=yes'] : []),
      'root@' + host,
      command,
    ],
    { input },
  )
const remote = '/tmp/moonfin-' + crypto.randomUUID() + '.ipk'
// The webOS installer reports progress on a subscription. Wait for its terminal state.
function install(id, path) {
  const { spawn, execFileSync } = require('node:child_process')
  const proc = spawn('luna-send', [
    '-i',
    'luna://com.webos.appInstallService/dev/install',
    JSON.stringify({ id, ipkUrl: path, subscribe: true }),
  ])
  const timer = setTimeout(() => {
    proc.kill()
    process.exitCode = 1
  }, 60000)
  let installed = false
  require('node:readline')
    .createInterface({ input: proc.stdout })
    .on('line', (line) => {
      const result = JSON.parse(line)
      const state = result.details?.state || ''
      if (result.returnValue === false || /failed/i.test(state)) throw Error(line)
      if (!installed && /installed|^success/i.test(state)) {
        installed = true
        proc.kill()
        const launch = JSON.parse(
          execFileSync('luna-send', ['-n', '1', 'luna://com.webos.applicationManager/launch', JSON.stringify({ id })], { timeout: 8000 }),
        )
        if (!launch.returnValue) throw Error(JSON.stringify(launch))
      }
    })
  proc.on('close', () => {
    clearTimeout(timer)
    if (!installed) process.exitCode = 1
  })
}
try {
  ssh('set -C; cat > ' + remote + ' && chmod 644 ' + remote, readFileSync(ipk))
  ssh('node -', '(' + install.toString() + ')(' + JSON.stringify(id) + ',' + JSON.stringify(remote) + ')')
} finally {
  ssh('rm -f ' + remote)
}
const entry = readFileSync('out/webos-test/index.html', 'utf8').match(/data-src="([^"]+)"/)?.[1]
assert(entry, 'Missing test entry')
let report
for (let attempt = 0; attempt < 12; attempt++) {
  await sleep(1500)
  let result
  try {
    result = JSON.parse(run(process.execPath, ['tools/browser-probe.js', host, id, '--decode'], { timeout: 20000 }))
  } catch (e) {
    if (e.status === 2) continue
    throw e
  }
  if (result.runtime?.ready && result.runtime.visible && result.runtime.entry === entry) {
    report = result
    break
  }
}
assert(report, 'Moonfin failed to render')
const data = { system, ipkBytes: statSync(ipk).size, ...report }
writeFileSync(dir + '/' + label + '.json', JSON.stringify(data, null, 2) + '\n')
console.log(label, data.ipkBytes, report.runtime, report.assets)
assert.match(report.userAgent, /Chrome\/(13[2-9]|1[4-9]\d|[2-9]\d\d)\./)
assert.equal(report.protocol, 'file:')
assert(report.webgl2 && report.localFetch.readable)
assert.deepEqual(
  Object.keys(report.apis).filter((k) => !report.apis[k]),
  [],
)
assert(Object.values(report.assets).every(Boolean))
assert(report.media['video/mp4; codecs="avc1.640028"'].mse)
assert.deepEqual([report.runtime.width, report.runtime.height], [1920, 1080])
assert.equal(report.runtime.bitmap, true)
assert.equal(report.runtime.decode, 'playing')

if (process.env.MOONFIN_STREAM_CHECK === '1') {
  console.log('Checking Jellyfin playback and return to the focused page')
  data.stream = JSON.parse(run(process.execPath, ['tools/profile-tv.mjs', host, 'smoke']))
  writeFileSync(dir + '/' + label + '.json', JSON.stringify(data, null, 2) + '\n')
  console.log(data.stream)
}
