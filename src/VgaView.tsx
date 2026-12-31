import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  Crop,
  Monitor,
  RotateCcw,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
} from 'lucide-react'
import { decodeVga, frameAt, type VgaPins, type VgaCrop } from './vga.ts'
import { Dialog, Picker } from './Dialogs.tsx'
import type { T } from './model.ts'
import type { Signal } from './vcd.ts'

const fields = { clk: 'PCLK', hsync: 'HSYNC', vsync: 'VSYNC', r: 'RED', g: 'GREEN', b: 'BLUE' }
type Field = keyof VgaPins
const keys = Object.keys(fields) as Field[]
export default function VgaView({
  t,
  signals,
  detected,
  now,
  back,
  full,
  toggle,
}: {
  t: T
  signals: Signal[]
  detected?: VgaPins
  now: number
  back: () => void
  full: boolean
  toggle: () => void
}) {
  const [pins, setPins] = useState<Partial<VgaPins>>(detected ?? {})
  const [crop, setCrop] = useState<VgaCrop>()
  const [edit, setEdit] = useState<Field | 'crop'>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const result = useMemo(() => {
    if (!keys.every((k) => pins[k])) return null
    try {
      return decodeVga(pins as VgaPins, crop)
    } catch (err) {
      return (err as Error).message
    }
  }, [pins, crop])
  const frames = Array.isArray(result) ? result : []
  const frame = frameAt(frames, now)
  useLayoutEffect(() => {
    if (!frame || !canvas.current) return
    canvas.current
      .getContext('2d')
      ?.putImageData(new ImageData(frame.pixels, frame.width, frame.height), 0, 0)
  }, [frame])
  return (
    <>
      <section className={'panel device' + (full ? ' full' : '')}>
        <div className="panel-head">
          <h2>
            <Monitor />
            {t('VGA 预览', 'VGA preview')}
          </h2>
          <div className="tools">
            <button onClick={back}>{t('切回开发板', 'Board')}</button>
            <button onClick={toggle} title={t('切换全屏', 'Toggle full screen')}>
              {full ? <Minimize2 /> : <Maximize2 />}
            </button>
          </div>
        </div>
        <div className="screen">
          {frame ? (
            <>
              <canvas ref={canvas} width={frame.width} height={frame.height} />
              <code>
                {frame.width} × {frame.height}　{t('帧', 'Frame')} {frames.indexOf(frame) + 1}/
                {frames.length}
              </code>
            </>
          ) : (
            <p>
              {typeof result === 'string'
                ? result
                : t(
                    '请连接 PCLK、低电平有效的行场同步信号和 RGB 通道。',
                    'Map PCLK, active-low syncs and RGB to see the image.',
                  )}
            </p>
          )}
        </div>
      </section>
      <section className="panel mapping">
        <div className="panel-head">
          <h2>
            <SlidersHorizontal />
            {t('视频信号', 'VGA signals')}
          </h2>
          <button onClick={() => setEdit('crop')}>
            <Crop />
            {t('裁剪', 'Crop')}
          </button>
          <button
            onClick={() => {
              setPins(detected ?? {})
              setCrop(undefined)
            }}
            aria-label={t('重置', 'Reset')}
          >
            <RotateCcw />
          </button>
        </div>
        <div className="pin-list video">
          {keys.map((k) => (
            <div className="pin" key={k}>
              <span>{fields[k]}</span>
              <button className="assignment" onClick={() => setEdit(k)}>
                <code>{pins[k]?.path ?? t('未连接', 'Unmapped')}</code>
                <ChevronDown />
              </button>
            </div>
          ))}
        </div>
      </section>
      {edit && (
        <Dialog
          title={edit === 'crop' ? t('裁剪画面', 'Crop') : fields[edit]}
          close={() => setEdit(undefined)}
        >
          {edit === 'crop' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const fd = new FormData(e.currentTarget)
                setCrop({
                  x: Number(fd.get('x')),
                  y: Number(fd.get('y')),
                  width: Number(fd.get('width')),
                  height: Number(fd.get('height')),
                })
                setEdit(undefined)
              }}
            >
              <div className="settings">
                <p>
                  {t(
                    '按同步脉冲之后的第一个像素和第一行计算偏移。',
                    'Offsets start at the first post-sync pixel and line.',
                  )}
                </p>
                {(['x', 'y', 'width', 'height'] as const).map((k) => (
                  <label key={k}>
                    {k}
                    <input
                      name={k}
                      type="number"
                      min={k === 'x' || k === 'y' ? 0 : 1}
                      max={4096}
                      required
                      defaultValue={crop?.[k] ?? (k === 'x' || k === 'y' ? 0 : frame?.[k])}
                    />
                  </label>
                ))}
              </div>
              <footer>
                <button
                  type="button"
                  onClick={() => {
                    setCrop(undefined)
                    setEdit(undefined)
                  }}
                >
                  {t('重置', 'Reset')}
                </button>
                <button className="primary">{t('应用', 'Apply')}</button>
              </footer>
            </form>
          ) : (
            <Picker
              t={t}
              signals={signals.filter((s) => s.width <= ('rgb'.includes(edit) ? 8 : 1))}
              selected={[pins[edit]?.id ?? '']}
              toggle={(s) => {
                setPins({ ...pins, [edit]: s })
                setEdit(undefined)
              }}
            />
          )}
        </Dialog>
      )}
    </>
  )
}
