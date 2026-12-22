import { For, createMemo } from 'solid-js'
import { faceDy, themeSpacing } from '../../text.js'
import { theme, glowShadow } from '../../theme.js'
import { tx } from '../../fx.js'
export default function SidebarRow(props) {
  const t = createMemo(() => theme())
  // Pixel themes square off the nav's pills and buttons.
  const radius = () => (t().isPixel ? 0 : 28)
  const glows = createMemo(() => t().focusGlow.map(glowShadow))
  const ink = () => (props.focused ? t().navFocusInk : props.row.active ? t().onSurface : props.row.rest)
  const fx = () => ({ duration: props.fx })
  const grow = () => ({ duration: props.widthMs })
  return (
    <view
      ref={props.ref}
      x={props.x}
      y={props.y}
      width={props.w}
      height={props.row.h}
      transition={tx({ y: { duration: props.slideMs }, width: grow() })}
    >
      <view>
        <For each={glows()}>
          {(g) => (
            <view
              width={props.w}
              height={props.row.h}
              borderRadius={radius()}
              color="#00000000"
              shadow={g.shadow}
              alpha={props.focused ? 1 : 0}
              transition={tx({ width: grow(), alpha: fx() })}
            />
          )}
        </For>
      </view>
      <view
        width={props.w}
        height={props.row.h}
        borderRadius={radius()}
        color={t().navActiveSide}
        alpha={props.row.active ? 1 : 0}
        transition={tx({ width: grow() })}
      />
      <view
        width={props.w}
        height={props.row.h}
        borderRadius={radius()}
        color={t().navFocusFill}
        alpha={props.focused ? 1 : 0}
        transition={tx({ width: grow(), alpha: fx() })}
      />
      <view
        x={15}
        y={15}
        width={38}
        height={38}
        src={props.row.icon || undefined}
        alpha={props.row.icon ? 1 : 0}
        color={ink()}
        transition={tx({ color: fx() })}
      />
      <text
        letterSpacing={themeSpacing()}
        fontFamily={props.row.font}
        fontSize={20}
        x={67}
        y={26 + faceDy(20, true)}
        lineHeight={1}
        maxWidth={178}
        maxLines={1}
        color={ink()}
        alpha={props.open ? 1 : 0}
        transition={tx({ color: fx(), alpha: { duration: 150 } })}
      >
        {props.row.label}
      </text>
    </view>
  )
}
