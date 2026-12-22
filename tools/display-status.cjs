// Stream over SSH to webOS Node. Report only display properties.
const { execFileSync } = require('node:child_process')
function read(service, params = {}) {
  return JSON.parse(execFileSync('luna-send', ['-n', '1', 'luna://' + service, JSON.stringify(params)], { timeout: 2500 }))
}
const display = read('com.webos.service.videooutput/getStatus').video.find((x) => x.connected && x.sink === 'MAIN')
const settings = read('com.webos.settingsservice/getSystemSettings', { category: 'picture', keys: ['pictureMode'] })
console.log(
  JSON.stringify({
    dynamicRange: settings.dimension?.dynamicRange,
    hdr: display?.videoInfo?.hdrType,
    width: display?.width,
    height: display?.height,
    fps: display?.frameRate,
  }),
)
