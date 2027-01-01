import { useEffect, useRef, useState, useId, type ReactNode, type MouseEventHandler } from 'react'
import {
  Activity,
  ArrowLeftRight,
  Box,
  ChartNoAxesCombined,
  Crosshair,
  ChevronRight,
  CircuitBoard,
  CodeXml,
  FlaskConical,
  Library,
  ListMinus,
  Radio,
  Repeat2,
  TestTube2,
  Timer,
  Waypoints,
  type LucideIcon,
} from 'lucide-react'
import type { T } from '../model.ts'
export type Screen =
  | 'design'
  | 'wave'
  | 'stream'
  | 'trigger'
  | 'protocols'
  | 'verify'
  | 'properties'
  | 'reducer'
  | 'regression'
  | 'synthesis'
  | 'paths'
  | 'hardware'
export const titles = (t: T) => ({
  design: t('设计', 'Design'),
  wave: t('波形', 'Waves'),
  stream: t('数据流事务', 'Transactions'),
  trigger: t('时序触发器', 'Trace triggers'),
  protocols: t('协议解码', 'Protocols'),
  verify: t('波形与等价验证', 'Assertions & equivalence'),
  properties: t('时序断言', 'Temporal checks'),
  reducer: t('缩减激励', 'Failure reduction'),
  regression: t('回归测试', 'Regression'),
  synthesis: t('逻辑综合', 'Synthesis'),
  paths: t('逻辑路径', 'Logic paths'),
  hardware: t('硬件配置', 'Hardware'),
})
function visibleActions(node: Element | null) {
  return Array.from(node?.querySelectorAll<HTMLElement>('button:not(:disabled),a') ?? []).filter(
    (item) => item.getClientRects().length > 0,
  )
}
export function Menu({
  trigger,
  label,
  active = false,
  test,
  children,
  kind = 'group',
}: {
  trigger: ReactNode
  label: string
  active?: boolean
  test: string
  children: ReactNode
  kind?: 'group' | 'options'
}) {
  const [open, set] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) set(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        set(false)
        toggle.current?.focus()
        event.stopPropagation()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open])
  return (
    <div className={'nav-drop drop-' + kind} ref={ref}>
      <button
        data-testid={test}
        ref={toggle}
        aria-label={label}
        title={label}
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        aria-pressed={kind === 'group' ? active : undefined}
        onClick={() => set(!open)}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowRight'].includes(e.key)) {
            set(true)
            e.preventDefault()
            e.stopPropagation()
            requestAnimationFrame(() =>
              visibleActions(ref.current?.querySelector('.nav-pop') ?? null)[0]?.focus(),
            )
          }
        }}
      >
        {trigger}
      </button>
      {open && (
        <div
          id={id}
          className="nav-pop"
          role="group"
          aria-label={label}
          onClick={(e) => {
            if ((e.target as Element).closest('button,a')) set(false)
          }}
          onKeyDown={(e) => {
            if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
            e.preventDefault()
            e.stopPropagation()
            const entries = visibleActions(e.currentTarget)
            const index = entries.indexOf(document.activeElement as HTMLElement)
            entries[
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? entries.length - 1
                  : (index + (e.key === 'ArrowUp' ? -1 : 1) + entries.length) % entries.length
            ]?.focus()
          }}
        >
          {children}
        </div>
      )}
    </div>
  )
}
type Item = [Screen, LucideIcon, string]
export function Rail({
  t,
  screen,
  choose,
  navigate,
}: {
  t: T
  screen: Screen
  choose: (s: Screen) => void
  navigate: MouseEventHandler<HTMLAnchorElement>
}) {
  const heading = titles(t)
  const groups: { key: string; title: string; Icon: LucideIcon; items: Item[] }[] = [
    {
      key: 'analysis',
      title: t('分析', 'Analyze'),
      Icon: ChartNoAxesCombined,
      items: [
        ['stream', ArrowLeftRight, t('握手、阻塞与延迟', 'Handshakes, stalls and latency')],
        ['trigger', Crosshair, t('按事件与等待周期筛选片段', 'Find events and latency windows')],
        ['protocols', Radio, 'UART, SPI, I²C'],
      ],
    },
    {
      key: 'verify',
      title: t('验证', 'Verify'),
      Icon: FlaskConical,
      items: [
        [
          'verify',
          TestTube2,
          t('检查信号、输入向量与 SAT 反例', 'Signal checks, input vectors and SAT'),
        ],
        ['properties', Timer, t('按时钟沿检查响应与覆盖', 'Clocked rules and coverage')],
        ['regression', Repeat2, t('批量运行种子，对比历史结果', 'Seed sweeps and run history')],
        ['reducer', ListMinus, t('找出重现故障的输入', 'Isolate failure-inducing inputs')],
      ],
    },
    {
      key: 'build',
      title: t('实现', 'Build'),
      Icon: Box,
      items: [
        ['synthesis', Box, t('生成网表与原理图', 'Netlist and schematic')],
        ['paths', Waypoints, t('检查组合层数和扇出', 'Gate depth and fanout')],
        ['hardware', CircuitBoard, t('引脚分配与 Quartus 工程', 'Pin mapping and Quartus export')],
      ],
    },
  ]
  return (
    <aside className="work-rail" aria-label={t('工作区', 'Workspace')}>
      {(['design', 'wave'] as const).map((id) => {
        const Icon = id === 'design' ? CodeXml : Activity
        return (
          <button
            key={id}
            data-testid={'view-' + id}
            aria-pressed={id === screen}
            onClick={() => choose(id)}
          >
            <Icon />
            {heading[id]}
          </button>
        )
      })}
      <i />
      {groups.map(({ key, title, Icon, items }) => (
        <Menu
          key={key}
          label={title}
          active={items.some(([s]) => s === screen)}
          test={'group-' + key}
          trigger={
            <>
              <Icon />
              {title}
              <ChevronRight className="group-mark" />
            </>
          }
        >
          <small>{title}</small>
          {items.map(([s, I, desc]) => (
            <button
              key={s}
              data-testid={'view-' + s}
              aria-pressed={screen === s}
              onClick={() => choose(s)}
            >
              <I />
              <span>
                {heading[s]}
                <small>{desc}</small>
              </span>
            </button>
          ))}
        </Menu>
      ))}
      <div className="rail-last">
        <a href="./?view=library" onClick={navigate}>
          <Library />
          {t('工程库', 'Library')}
        </a>
      </div>
    </aside>
  )
}
