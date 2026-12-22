import { Show } from 'solid-js'
import { setNavHandle } from '../../app/focus.js'
import Sidebar from './nav/Sidebar.jsx'
// `show` is App's chrome rule, and `hidden` fades the nav while a full-screen trailer plays. App
// focuses it through the handle, which hands focus to the sidebar on screen.
export default function NavBar(props) {
  let sidebar
  const handle = {
    available: () => !!props.show && !!sidebar,
    focus: () => sidebar && sidebar.setFocus(),
  }
  setNavHandle(handle)
  if (props.ref) props.ref(handle)
  // A container of its own, so the nav keeps its place under the overlays when it shows after sign-in.
  return (
    <view>
      <Show when={props.show}>
        <Sidebar ref={(n) => (sidebar = n)} hidden={props.hidden} />
      </Show>
    </view>
  )
}
