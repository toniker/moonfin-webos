#!/bin/sh
# Usage: tools/tv-probe.sh root@TV > system.json
# Stream to webOS Node over SSH. No files are installed on the TV.
set -eu
host=${1:?expected user@TV}
set -- -o BatchMode=yes -o ConnectTimeout=8
if [ "$(uname)" = Darwin ]; then set -- "$@" -o UseKeychain=yes; fi
exec ssh "$@" "$host" 'node -' <<'JS'
const fs = require('fs')
const {execFileSync} = require('child_process')
function query(cmd, ...args) {
  try {
    return execFileSync(cmd, args, {timeout: 4000, encoding:'utf8', stdio:['ignore','pipe','ignore']}).trim() || null
  } catch { return null }
}
function read(path) {
  try { return fs.readFileSync(path,'utf8').replace(/\0/g,'').trim() } catch { return null }
}
const keys = ['firmwareVersion','modelName','sdkVersion','UHD','OLED']
const raw = query('luna-send','-n','1','luna://com.webos.service.tv.systemproperty/getSystemInfo',JSON.stringify({keys}))
let properties = {}
try { properties = JSON.parse(raw) || {} } catch {}
const cpu = read('/proc/cpuinfo')
const mem = read('/proc/meminfo')
const libs = path => fs.readdirSync(path).sort()
const disk = fs.statfsSync('/media/internal')
console.log(JSON.stringify({
  model: properties.modelName || query('nyx-cmd','DeviceInfo','query','model_name'),
  firmware: properties.firmwareVersion || null,
  sdk: properties.sdkVersion || null, UHD: properties.UHD ?? null, OLED: properties.OLED ?? null,
  release: read('/etc/starfish-release'), kernel: query('uname','-smr'),
  soc: read('/proc/device-tree/model'), cores: cpu.match(/^processor\s*:/gm)?.length,
  cpuParts: cpu.match(/^CPU part.*$/gm), features: cpu.match(/^Features\s*:\s*(.*)/m)?.[1],
  memoryKiB: Object.fromEntries([...mem.matchAll(/^(MemTotal|MemAvailable|SwapTotal|SwapFree):\s+(\d+)/gm)].map(m=>[m[1],Number(m[2])])),
  availableStorageMiB: Math.floor(disk.bavail * disk.bsize / 1048576),
  displayDriver: read('/sys/class/drm/card0/device/uevent')?.split('\n')[0],
  libraries: libs('/usr/lib').filter(n=>/^lib(GLES|EGL|avcodec|vulkan|OpenCL|mali)/i.test(n)),
  mediaPlugins: libs('/usr/lib/gstreamer-1.0').filter(n=>/dec|dolby|dts|h26|av1|vp9|lg|aac|opus|matroska/i.test(n))
}, null, 2))
JS
