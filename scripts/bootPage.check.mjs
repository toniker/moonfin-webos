import assert from 'node:assert/strict'
import { bootTags, combine } from './bootPage.mjs'
const modernHtml = `<html><head></head><body><div id="app"></div>
    <script crossorigin id="vite-legacy-polyfill" src="./assets/polyfills-legacy-C.js"></script>
    <script crossorigin id="vite-legacy-entry" data-src="./assets/index-legacy-D.js">System.import(document.getElementById('vite-legacy-entry').getAttribute('data-src'))</script></body></html>`


const html = combine(modernHtml)
assert.ok(html.includes(bootTags(modernHtml).modern))
assert.ok(!/crossorigin|nomodule|document.write/.test(html))
assert.equal(html.match(/System.import/g).length, 1)
assert.ok(!combine(modernHtml, '<script src="ota.js"></script>').includes('System.import'))
assert.throws(() => combine('<html></html>'))
assert.throws(() => bootTags('<body></body>'))
