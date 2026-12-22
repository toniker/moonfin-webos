import { onCleanup, onMount } from 'solid-js'
import { spinnerArc, spinnerTrack } from './loading/art.js'
import { drawn } from './sprite.js'

const SIZE = 170
const PERIOD_MS = 1200

export default function LoadingAnimation(props) {
  let arc
  onMount(() => {
    const start = performance.now()
    let raf
    let wait
    const frame = () => {
      if (!drawn(arc)) {
        wait = setTimeout(() => (raf = requestAnimationFrame(frame)), 250)
        return
      }
      arc.lng.rotation = (2 * Math.PI * ((performance.now() - start) % PERIOD_MS)) / PERIOD_MS
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    onCleanup(() => {
      clearTimeout(wait)
      cancelAnimationFrame(raf)
    })
  })

  return (
    <view width={1920} height={1080} color={props.dimmed ? '#00000073' : '#00000000'}>
      <view x={(1920 - SIZE) / 2} y={(1080 - SIZE) / 2} width={SIZE} height={SIZE}>
        <view width={SIZE} height={SIZE} src={spinnerTrack(SIZE)} />
        <view ref={arc} width={SIZE} height={SIZE} src={spinnerArc(SIZE)} />
      </view>
    </view>
  )
}
