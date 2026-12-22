import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const origin = new URL(process.env.JELLYFIN_URL)
if (origin.protocol !== 'https:') throw new Error('JELLYFIN_URL must use HTTPS')
const server = origin.origin
const password = (await readFile(process.argv[2], 'utf8')).replace(/\r?\n$/, '')
const response = await fetch(`${server}/Users/AuthenticateByName`, {
  method: 'POST',
  redirect: 'error',
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'MediaBrowser Client="Moonfin", Device="Snapshots", DeviceId="moonfin-visual", Version="3.2.0"'
  },
  body: JSON.stringify({ Username: 'snapshots', Pw: password })
})
if (!response.ok) throw new Error(`Jellyfin login failed: ${response.status}`)
const { User, AccessToken } = await response.json()
if (User?.Name !== 'snapshots' || !AccessToken) throw new Error('Invalid snapshot session')
const dir = join(homedir(), '.moonfin-visual')
await mkdir(dir, { recursive: true, mode: 0o700 })
await writeFile(join(dir, 'session.json'), JSON.stringify({ server, result: { User, AccessToken } }), { mode: 0o600 })
