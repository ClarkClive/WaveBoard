import { useState, type CSSProperties } from 'react'
import type { T } from '../model.ts'
import { clamp } from './instruments.ts'

function load(key: string, fallback: number, min: number, max: number) {
  try {
    const n = Number(localStorage.getItem('wb:split:' + key))
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback
  } catch {
    return fallback
  }
}
export function useSplits(t: T) {
  const [left, x] = useState(() => load('left', 65, 46, 76))
  const [top, y] = useState(() => load('top', 54, 34, 76))
  const vars = { '--desk-x': left + '%', '--desk-y': top + '%' } as CSSProperties
  const make = (vertical: boolean) => {
    const id = vertical ? 'left' : 'top',
      fallback = vertical ? 65 : 54,
      min = vertical ? 46 : 34
    const pos = vertical ? left : top
    const update = (value: number) => {
      const v = clamp(Math.round(value), min, 76)
      if (vertical) x(v)
      else y(v)
      try {
        localStorage.setItem('wb:split:' + id, String(v))
      } catch {
        /* session only */
      }
    }
    const label = vertical ? t('调整编辑器宽度', 'Resize editor') : t('调整波形高度', 'Resize waves')
    return (
      <div
        role="separator"
        tabIndex={0}
        aria-label={label}
        title={label + t(' · 双击还原', ' · Double-click to reset')}
        aria-orientation={vertical ? 'vertical' : 'horizontal'}
        aria-valuenow={pos}
        aria-valuemin={min}
        aria-valuemax={76}
        className={'d-divider d-' + id}
        onDoubleClick={() => update(fallback)}
        onPointerDown={(e) => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const rect = e.currentTarget.parentElement!.getBoundingClientRect()
          update(
            100 *
              (vertical ? (e.clientX - rect.left) / rect.width : (e.clientY - rect.top) / rect.height),
          )
        }}
        onKeyDown={(e) => {
          if (e.key === 'Home') {
            update(fallback)
            e.preventDefault()
            e.stopPropagation()
          }
          if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
          e.stopPropagation()
          e.preventDefault()
          update(pos + (['ArrowDown', 'ArrowRight'].includes(e.key) ? 2 : -2))
        }}
      />
    )
  }
  return {
    vars,
    splitters: (
      <>
        {make(true)}
        {make(false)}
      </>
    ),
  }
}
