// Stage one webOS build. MOONFIN_FLAVOR=test keeps the installed release intact.
import { cpSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { bootTags, combine } from './bootPage.mjs'
import { OTA_BOOT, applyOta, otaKey } from './ota/index.mjs'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..', import.meta.url))
// npm's global tools are .cmd files and need a shell on Windows.
const isWindows = process.platform === 'win32'
const tool = (cmd, args) => execFileSync(cmd, isWindows ? args.map((a) => `"${a}"`) : args, { stdio: 'inherit', shell: isWindows })
const target = 'webos'
const test = process.env.MOONFIN_FLAVOR === 'test'
if (!['', 'test', 'release'].includes(process.env.MOONFIN_FLAVOR || ''))
  throw new Error(`MOONFIN_FLAVOR is test or release, not ${process.env.MOONFIN_FLAVOR}`)
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const meta = join(root, 'packaging', target)
const out = join(root, 'out')
const modern = join(root, 'dist/webos-modern')
const page = readFileSync(join(modern, 'index.html'), 'utf8')
const ota = otaKey()
const stage = () => {
  const dir = join(out, test ? 'webos-test' : 'webos-release')
  rmSync(dir, { recursive: true, force: true })
  cpSync(modern, dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), combine(page, ota ? OTA_BOOT : ''))
  return dir
}

const sizeOf = (file) => `${(statSync(file).size / 1048576).toFixed(1)} MB`
const scripts = (d) =>
  readdirSync(join(d, 'assets'))
    .filter((n) => n.endsWith('.js'))
    .map((n) => `assets/${n}`)
// Once every file of the package is staged, since the update loader's shell hash covers them all.
const addOta = (dir, extraRoots) => {
  if (!ota) return
  const files = { modern: scripts(modern) }
  applyOta({ dir, platform: target, version, tags: bootTags(page), files, extraRoots, outDir: out })
}
mkdirSync(out, { recursive: true })

{
  const dir = stage()
  if (test && process.env.MOONFIN_TV_CHECK) {
    // A silent, local decode test independent of accounts and streaming servers.
    tool('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=black:s=320x180:r=24:d=2',
      '-vcodec',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      join(dir, 'check.mp4'),
    ])
  }
  for (const f of ['icon-80.png', 'icon-130.png', 'splash.png']) cpSync(join(meta, f), join(dir, f))
  const appinfo = { ...JSON.parse(readFileSync(join(meta, 'appinfo.json'), 'utf8')), version }
  if (test) Object.assign(appinfo, { id: 'org.moonfin.solidtv', title: 'Moonfin SolidTV' })
  writeFileSync(join(dir, 'appinfo.json'), JSON.stringify(appinfo, null, 4) + '\n')
  addOta(dir, test ? [] : [[join(meta, 'service'), 'service/']])
  // webOS names a service after its app, so only the release carries the Luna service the app
  // calls for TLS fallback, relaunch after an update and Developer Mode renewal.
  const ares = ['--no-minify', '-o', out, dir]
  if (!test) ares.push(join(meta, 'service'))
  tool('ares-package', ares)
  let ipk = join(out, `${appinfo.id}_${version}_all.ipk`)
  if (!test) {
    const named = join(out, `Moonfin_webOS_v${version}.ipk`)
    renameSync(ipk, named)
    ipk = named
    // The Homebrew Channel's repository entry, in the shape earlier releases published it.
    const manifest = {
      id: appinfo.id,
      version,
      type: 'web',
      title: appinfo.title,
      appDescription: 'Moonfin is an enhanced Jellyfin client for LG C5 with webOS 26',
      iconUri: 'https://raw.githubusercontent.com/Moonfin-Client/Smart-TV/main/packaging/webos/icon-130.png',
      sourceUrl: 'https://github.com/Moonfin-Client/Smart-TV',
      rootRequired: false,
      ipkUrl: `Moonfin_webOS_v${version}.ipk`,
      ipkHash: { sha256: createHash('sha256').update(readFileSync(ipk)).digest('hex') },
    }
    writeFileSync(join(out, 'org.moonfin.webos.manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  }
  console.log(`${ipk} (${sizeOf(ipk)})`)
}
