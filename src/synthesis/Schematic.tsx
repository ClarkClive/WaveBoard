import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Maximize2, Minus, Plus, Scan } from 'lucide-react'
import type { T } from '../model.ts'
import type { Block, Diagram, NodeKind } from './netlist.ts'

const colors: Record<NodeKind, string> = {
  input: '#68dfbc',
  output: '#77bcff',
  inout: '#74dedb',
  constant: '#b3bac6',
  logic: '#8cb9f9',
  register: '#c4a1ff',
  memory: '#ef95b5',
  mux: '#f4c36e',
  module: '#74e7cb',
}
const badge: Partial<Record<NodeKind, string>> = {
  input: 'IN',
  output: 'OUT',
  inout: 'I/O',
  constant: 'CONST',
}
function short(text: string, len: number) {
  return text.length > len ? text.slice(0, len - 1) + '…' : text
}
function Symbol({ node: n, selected }: { node: Block; selected: boolean }) {
  const color = colors[n.kind]
  const io = badge[n.kind]
  return (
    <>
      <title>
        {n.title} · {n.name}
      </title>
      <rect
        width={n.width}
        height={n.height}
        rx={io ? 20 : 7}
        fill="#171d25"
        stroke={color}
        strokeOpacity={selected ? 1 : 0.64}
        strokeWidth={selected ? 2.5 : 1.3}
      />
      <rect
        width={n.width}
        height={io ? n.height : 31}
        fill={color}
        fillOpacity={selected ? 0.21 : 0.08}
        rx={io ? 20 : 7}
      />
      {io ? (
        <>
          <text x={64} y={17} textAnchor="middle" fontSize={10} fill={color} fontWeight={700}>
            {io} · {n.pins[0].width}b
          </text>
          <text x={64} y={34} textAnchor="middle" fontSize={13} fill="#eff4f9">
            {short(n.title, 13)}
          </text>
        </>
      ) : (
        <>
          <text x={90} y={21} textAnchor="middle" fontWeight={700} fontSize={14} fill={color}>
            {short(n.title, 18)}
          </text>
          {n.pins.map((p) => (
            <text
              key={p.id}
              x={p.out ? n.width - 10 : 10}
              y={p.y + 4}
              fontSize={12}
              textAnchor={p.out ? 'end' : 'start'}
              fill="#d3dce6"
            >
              {short(p.label, p.width > 1 ? 5 : 9)}
              {p.width > 1 && (
                <tspan fontSize={10} fill="#9aa6b3">
                  {' '}
                  {p.width}b
                </tspan>
              )}
              <title>
                {p.label} · {p.width}b {p.net}
              </title>
            </text>
          ))}
        </>
      )}
      {n.pins.map((p) => (
        <circle key={p.id} cx={p.out ? n.width : 0} cy={p.y} r={3.5} stroke="#11171c" fill={color} />
      ))}
    </>
  )
}
type View = { x: number; y: number; k: number }
function zoom(prev: View, delta: number, x: number, y: number) {
  const k = Math.max(0.025, Math.min(4, prev.k * delta))
  return { x: x - ((x - prev.x) * k) / prev.k, y: y - ((y - prev.y) * k) / prev.k, k }
}
type Props = {
  diagram: Diagram
  t: T
  active: boolean
  selected?: string
  select: (id?: string) => void
  open: (node: Block) => void
}
export default function Schematic({ diagram, t, active, selected, select, open }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [manual, setManual] = useState<View>()
  const drag = useRef<{ x: number; y: number; view: View; pointer: number; moving: boolean } | null>(
    null,
  )
  const moved = useRef(false)
  const k = Math.min(1.45, size.w / diagram.width, size.h / diagram.height) || 1
  const view = manual ?? { x: (size.w - diagram.width * k) / 2, y: (size.h - diagram.height * k) / 2, k }
  const current = useRef(view)
  current.current = view
  useEffect(() => {
    const area = container.current!
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width && entry.contentRect.height)
        setSize({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    observer.observe(area)
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      const rect = area.getBoundingClientRect()
      setManual((prev) =>
        zoom(
          prev ?? current.current,
          Math.exp(-Math.sign(e.deltaY) * 0.16),
          e.clientX - rect.left,
          e.clientY - rect.top,
        ),
      )
    }
    area.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      area.removeEventListener('wheel', wheel)
    }
  }, [])
  useEffect(() => {
    if (!active) drag.current = null
  }, [active])
  function start(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || !e.isPrimary) return
    moved.current = false
    drag.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId, view, moving: false }
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId || !e.buttons) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (Math.abs(dx) + Math.abs(dy) < 4 && !d.moving) return
    if (!d.moving) e.currentTarget.setPointerCapture(e.pointerId)
    d.moving = true
    moved.current = true
    setManual({ x: d.view.x + dx, y: d.view.y + dy, k: d.view.k })
  }
  function change(factor: number) {
    setManual(zoom(view, factor, size.w / 2, size.h / 2))
  }
  const related = new Set([selected])
  for (const link of diagram.links)
    if (link.from === selected || link.to === selected) {
      related.add(link.from)
      related.add(link.to)
    }
  return (
    <div className="syn-scene" ref={container}>
      <svg
        data-testid="schematic"
        aria-label={t('RTL 逻辑电路图', 'RTL schematic')}
        tabIndex={0}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onClick={() => {
          if (!moved.current) select()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') select()
          if (e.key === '0') setManual(undefined)
          if (e.key === '+' || e.key === '=') change(1.25)
          if (e.key === '-') change(0.8)
          if (e.key.startsWith('Arrow')) {
            e.preventDefault()
            setManual({
              ...view,
              x: view.x + (e.key === 'ArrowLeft' ? 50 : e.key === 'ArrowRight' ? -50 : 0),
              y: view.y + (e.key === 'ArrowUp' ? 50 : e.key === 'ArrowDown' ? -50 : 0),
            })
          }
        }}
      >
        <g transform={'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')'}>
          {diagram.links.map((edge) => {
            const lit = edge.from === selected || edge.to === selected
            return (
              <path
                key={edge.id}
                d={edge.path}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                stroke={lit ? '#6bf5c3' : '#738ca8'}
                opacity={lit ? 1 : selected ? 0.18 : 0.8}
                strokeWidth={edge.count > 1 ? 2.7 : 1.5}
              >
                <title>{edge.count} bit</title>
              </path>
            )
          })}
          {diagram.nodes.map((n) => (
            <g
              key={n.id}
              transform={'translate(' + n.x + ' ' + n.y + ')'}
              className="syn-symbol"
              role="button"
              aria-label={n.title}
              aria-pressed={selected === n.id}
              tabIndex={0}
              opacity={!selected || related.has(n.id) ? 1 : 0.42}
              onClick={(e) => {
                e.stopPropagation()
                if (!moved.current) select(n.id)
              }}
              onDoubleClick={() => open(n)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  e.stopPropagation()
                  select(n.id)
                }
              }}
            >
              <Symbol node={n} selected={selected === n.id} />
            </g>
          ))}
        </g>
      </svg>
      <div className="syn-zoom">
        <button type="button" title={t('缩小', 'Zoom out')} onClick={() => change(0.8)}>
          <Minus />
        </button>
        <button type="button" title={t('实际大小', 'Actual size')} onClick={() => change(1 / view.k)}>
          {Math.round(view.k * 100)}%
        </button>
        <button type="button" title={t('放大', 'Zoom in')} onClick={() => change(1.25)}>
          <Plus />
        </button>
        <button type="button" title={t('适应窗口', 'Fit view')} onClick={() => setManual(undefined)}>
          <Scan />
        </button>
        {!!document.fullscreenEnabled && (
          <button
            type="button"
            title={t('全屏', 'Full screen')}
            onClick={() => {
              const root = container.current?.closest('.syn-shell')
              if (document.fullscreenElement) void document.exitFullscreen()
              else void root?.requestFullscreen().catch(() => {})
            }}
          >
            <Maximize2 />
          </button>
        )}
      </div>
    </div>
  )
}
