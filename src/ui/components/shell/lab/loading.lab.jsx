import { onCleanup, onMount } from 'solid-js'
import LoadingAnimation from '../LoadingAnimation.jsx'
import { getStore } from '../../../../state/store.js'

export default function LoadingLab(props) {
  const store = getStore()
  store.navVisible = false
  onMount(() => (window.__moonfinLabMounted = Date.now()))
  onCleanup(() => (store.navVisible = true))
  return (
    <view width={1920} height={1080} color="#000000ff">
      <LoadingAnimation dimmed={props.dimmed} />
    </view>
  )
}
