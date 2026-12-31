import { useEffect, useRef, useState, useMemo } from 'react'
import {
  ArrowUpRight,
  Check,
  Link2,
  Moon,
  Sun,
  Lightbulb,
  ChevronLeft,
  ChevronRight,
  Crosshair,
} from 'lucide-react'
import { unzlibSync } from 'fflate'
import { captures } from './captures.ts'
import { readScene, sceneQuery, width, height, pixelTime } from './harbor.ts'
import { shareUrl } from '../shareUrl.ts'
import type { T } from '../model.ts'

const bytes = unzlibSync(Uint8Array.from(atob(captures), (v) => v.charCodeAt(0)))
const pixels = new Uint8ClampedArray(bytes)
const frameSize = width * height * 4

export function Bay({ t }: { t: T }) {
  const [s, set] = useState(() => readScene(new URL(location.href)))
  const [point, highlight] = useState<{ x: number; y: number }>()
  const [copied, say] = useState(false)
  const [fallback, link] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const lamp = !!(s.mode & 2),
    night = !!(s.mode & 1)
  const start = (s.mode * 3 + s.frame) * frameSize
  const changes = useMemo(() => {
    const delta = ((s.mode ^ 2) * 3 + s.frame) * frameSize - start
    let count = 0
    for (let a = start; a < start + frameSize; a += 4)
      if (
        pixels[a] !== pixels[a + delta] ||
        pixels[a + 1] !== pixels[a + delta + 1] ||
        pixels[a + 2] !== pixels[a + delta + 2]
      )
        count++
    return count
  }, [s.mode, s.frame, start])
  const selected = point ?? s
  const offset = start + (selected.y * width + selected.x) * 4
  const rgb = Array.from(pixels.slice(offset, offset + 3))
    .map((b) => (b / 17).toString(16))
    .join('')
    .toUpperCase()
  useEffect(() => {
    canvas.current
      ?.getContext('2d')
      ?.putImageData(new ImageData(pixels.slice(start, start + frameSize), width, height), 0, 0)
  }, [start])
  useEffect(() => {
    say(false)
    link('')
  }, [s])
  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => say(false), 2200)
    return () => clearTimeout(id)
  }, [copied])
  const sample = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(width - 1, Math.floor(((e.clientX - rect.left) * width) / rect.width))),
      y: Math.max(0, Math.min(height - 1, Math.floor(((e.clientY - rect.top) * height) / rect.height))),
    }
  }
  const { href, portable } = shareUrl('?scene=' + sceneQuery(s))
  async function share() {
    try {
      await navigator.clipboard.writeText(href)
      say(true)
    } catch {
      link(href)
    }
  }
  return (
    <section className={'bay' + (night ? '' : ' dusk')}>
      <div className="bay-copy">
        <div className="kicker">
          <i />
          {t('交互实验', 'INTERACTIVE LAB')}
          <em /> RGB444 · VGA
        </div>
        <h1>
          {night ? t('海湾入夜，', 'Night falls.') : t('日落之前，', 'Before dusk,')}
          <br />
          <strong>{t('点亮灯塔。', 'Light the coast.')}</strong>
        </h1>
        <p>
          {t('拨动 KEY0，这一帧会有 ', 'Flip KEY0 to change ')}
          <b>{changes}</b>
          {t(
            ' 个像素改变。点击画面取样，进入电路追踪对应的 RGB 信号。',
            ' pixels in this frame. Pick a pixel and trace its RGB signals in the Verilog simulation.',
          )}
        </p>
        <div className="bay-actions">
          <a
            className="get-started"
            data-testid="open-scene"
            href={'./?lab=video&scene=' + sceneQuery(s)}
          >
            {t('进入电路', 'Open circuit')}
            <ArrowUpRight />
          </a>
          <button
            onClick={() => void share()}
            title={
              portable
                ? t(
                    '无需联网即可生成在线链接，打开链接时需要联网。',
                    'Generate an online link offline. Opening it requires internet access.',
                  )
                : undefined
            }
          >
            {copied ? <Check /> : <Link2 />}
            {copied
              ? t('已复制', 'Copied')
              : portable
                ? t('分享在线链接', 'Share online link')
                : t('分享画面', 'Share scene')}
          </button>
        </div>
        {fallback && (
          <input
            value={fallback}
            aria-label={t('复制链接', 'Copy link')}
            readOnly
            onFocus={(e) => e.target.select()}
          />
        )}
      </div>
      <div className="bay-device">
        <div className="bay-display">
          <canvas
            ref={canvas}
            data-testid="bay"
            width={width}
            height={height}
            aria-label={t('灯塔与帆船，点击取样', 'Lighthouse scene. Click to sample.')}
            onPointerMove={(e) => highlight(sample(e))}
            onPointerLeave={() => highlight(undefined)}
            onPointerDown={(e) => {
              set({ ...s, ...sample(e) })
              highlight(undefined)
            }}
            tabIndex={0}
            onKeyDown={(e) => {
              const k = e.key
              if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) return
              e.preventDefault()
              highlight(undefined)
              set({
                ...s,
                x: Math.max(
                  0,
                  Math.min(95, s.x + Number(k === 'ArrowRight') - Number(k === 'ArrowLeft')),
                ),
                y: Math.max(0, Math.min(53, s.y + Number(k === 'ArrowDown') - Number(k === 'ArrowUp'))),
              })
            }}
          />
          <i
            className="reticle"
            style={{
              left: (100 * (selected.x + 0.5)) / width + '%',
              top: (100 * (selected.y + 0.5)) / height + '%',
            }}
          />
          <div className="bay-readout" data-testid="pixel-info">
            <Crosshair />
            {selected.x}, {selected.y}
            <i style={{ background: '#' + rgb }} />
            {rgb}
            <em /> {pixelTime({ ...s, ...selected })} ns
          </div>
        </div>
        <div className="bay-controls">
          <button
            data-testid="beacon"
            aria-pressed={lamp}
            onClick={() => set({ ...s, mode: s.mode ^ 2 })}
          >
            <span className="flip" />
            <Lightbulb />
            <b>KEY0</b> {t('灯塔', 'Beam')}
          </button>
          <button
            data-testid="night"
            aria-pressed={night}
            onClick={() => set({ ...s, mode: s.mode ^ 1 })}
          >
            <span className="flip" />
            {night ? <Moon /> : <Sun />}
            <b>SW0</b> {t('夜景', 'Night')}
          </button>
          <div>
            <button
              aria-label={t('上一帧', 'Previous frame')}
              onClick={() => set({ ...s, frame: (s.frame + 2) % 3 })}
            >
              <ChevronLeft />
            </button>
            <code>{s.frame + 1}/3</code>
            <button
              aria-label={t('下一帧', 'Next frame')}
              onClick={() => set({ ...s, frame: (s.frame + 1) % 3 })}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
