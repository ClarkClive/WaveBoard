import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  AudioLines,
  CircleAlert,
  Cpu,
  Diamond,
  Disc3,
  Download,
  Drum,
  Eraser,
  FileCode2,
  ListMusic,
  Link2,
  Music2,
  Pause,
  Piano,
  Play,
  SkipBack,
  Triangle,
  Undo2,
  Waves,
} from 'lucide-react'
import { scaleInfo, type T } from '../model.ts'
import { saveFile, type DesignFile, type Project } from '../studio/project.ts'
import type { Trace } from '../vcd.ts'
import { decodeBar, type Decode } from './engine.ts'
import { encodeWav, maximumBpm, minimumBpm, renderBar } from './audio.ts'
import {
  lanes,
  maximumNote,
  minimumNote,
  noteName,
  patternFile,
  presets,
  readPattern,
  writePattern,
} from './pattern.ts'
import { patternLink } from './link.ts'
import { shareUrl } from '../shareUrl.ts'
import { usePlayer } from './usePlayer.ts'
import './pulse.css'

type Props = {
  p: Project
  tempo: (n: number) => void
  t: T
  busy: boolean
  trace?: Trace
  stale: boolean
  ok: boolean
  apply: (files: DesignFile[]) => void
  run: () => void
  seek: (time: number) => void
  close: () => void
}

const icons = [Disc3, Drum, Triangle, Diamond, AudioLines, Piano]
const colors = ['#63e2b7', '#ffae72', '#ffdd84', '#f48dad', '#ae9bff', '#73cbff']
const two = (value: number) => String(value).padStart(2, '0')
const notes = Array.from({ length: maximumNote - minimumNote + 1 }, (_, i) => i + minimumNote).map(
  (n) => (
    <option key={n} value={n}>
      {noteName(n)}
    </option>
  ),
)

function explanation(result: Extract<Decode, { ok: false }>, t: T) {
  switch (result.issue) {
    case 'pins':
      return t(
        '检查测试台中的 strobe、step、gates、note 和 led 端口。',
        'Check strobe, step, gates, note and led in the testbench.',
      )
    case 'strobe':
      return t('需录到 17 个有效的 strobe 上升沿。', 'Capture 17 valid rising edges of strobe.')
    case 'order':
      return t('step 应从 0 递增到 15，再回到 0。', 'step must count from 0 to 15 and wrap to 0.')
    case 'data':
      return t(
        '触发时存在 X 或 Z，请检查波形。',
        'An output contains X or Z at a trigger. Check the trace.',
      )
    case 'pitch':
      return t('note 超出 MIDI 24–84 范围。', 'note is outside the MIDI range 24–84.')
  }
}

// Show actual peak levels from the same buffer sent to Web Audio and WAV.
const Envelope = memo(function Envelope({ pcm }: { pcm?: Float32Array }) {
  const bars = 160
  const lines = Array.from({ length: bars }, (_, i) => {
    let peak = 0
    if (pcm) {
      const end = Math.floor(((i + 1) * pcm.length) / bars)
      for (let j = Math.floor((i * pcm.length) / bars); j < end; j++)
        peak = Math.max(peak, Math.abs(pcm[j]))
    }
    const h = Math.max(1, Math.round(peak * 28))
    return 'M' + (i * 3 + 1) + ' ' + (25 - h) + 'v' + 2 * h
  })
  return (
    <svg aria-hidden="true" viewBox="0 0 480 50" preserveAspectRatio="none">
      <path d={lines.join('')} stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
})

export default function Pulse(props: Props) {
  return <Sequencer key={props.p.id} {...props} />
}

function Sequencer({ p, tempo, t, busy, trace, stale, ok, apply, run, seek, close }: Props) {
  const source = p.files.find((f) => f.name === patternFile && f.role === 'data')?.text
  const initial = useMemo(() => readPattern(source ?? ''), [source])
  const [draft, setDraft] = useState<number[]>()
  const bpm = p.pulseBpm ?? 120
  const [sharing, setSharing] = useState(false)
  const [copied, mark] = useState(false)
  useEffect(() => setDraft(undefined), [source])
  const words = draft ?? initial
  useEffect(() => {
    mark(false)
  }, [bpm, words])
  const share = words ? shareUrl(patternLink(words, bpm)) : undefined
  const changed = Boolean(initial && draft?.some((word, i) => word !== initial[i]))
  const selectedPreset = presets.findIndex((preset) =>
    words?.every((word, i) => word === preset.words[i]),
  )
  const result = useMemo(() => trace && decodeBar(trace, p.bench), [trace, p.bench])
  const bar = !busy && ok && !stale && !changed && initial && result?.ok ? result.bar : undefined
  const pcm = useMemo(() => bar && renderBar(bar, bpm), [bar, bpm])
  const player = usePlayer(bar, pcm)
  const { step, playing, select } = player
  const trigger = bar?.triggers[step]
  const led = trigger ? '0x' + trigger.led.toString(16).toUpperCase().padStart(2, '0') : '—'
  const different =
    bar &&
    words &&
    bar.triggers.some((tr, i) => tr.gates !== (words[i] & 63) || tr.note !== words[i] >> 8)
  const state = busy ? 'loading' : changed ? 'changed' : bar ? 'ready' : 'error'
  const edit = (next: number[] | undefined, index = step) => {
    select(index)
    setDraft(next)
  }
  const submit = () => {
    select(step)
    if (changed && words) apply(writePattern(p.files, words))
    else run()
  }

  function message() {
    if (busy) return t('正在仿真，等待 Icarus 输出波形…', 'Simulating in Icarus. Waiting for the trace…')
    if (!initial)
      return t(
        '请检查 pattern.hex 中的 16 个四位十六进制字，音高范围为 24–84，保留位为 0。',
        'Check pattern.hex. Use 16 four-digit hex words, notes 24–84 and zero reserved bits.',
      )
    if (changed)
      return t(
        '节奏已改变。写入后再听，关闭将丢弃草稿。',
        'Apply to hear your edits. Closing discards the draft.',
      )
    if (stale || !ok || !result)
      return t('请先运行仿真以生成新波形。', 'Run the simulation to get a fresh trace.')
    if (!result.ok) return explanation(result, t)
    if (player.failed)
      return t(
        '浏览器未能播放声音，仍可导出 WAV。',
        'Audio playback failed. WAV export is still available.',
      )
    if (different)
      return t(
        '网格显示 ROM，声音与灯光使用 RTL 实际输出。',
        'The grid shows ROM. Audio and lights follow the RTL outputs.',
      )
    return t(
      '点亮格子编排节奏，点步号定位波形。',
      'Toggle pads to compose. Select a step to inspect its waveform.',
    )
  }

  return (
    <div className="pulse" data-testid="pulse">
      <div className="pulse-tools">
        <div className="pulse-transport">
          <button
            className="primary pulse-play"
            data-testid="pulse-play"
            aria-pressed={playing}
            onClick={player.toggle}
            disabled={!pcm}
          >
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            {playing ? t('暂停', 'Pause') : t('播放', 'Play')}
          </button>
          <button
            title={t('回到第一步', 'Return to start')}
            aria-label={t('回到第一步', 'Return to start')}
            className="outline"
            onClick={() => select(0)}
          >
            <SkipBack />
          </button>
          <label className="pulse-tempo">
            <input
              type="range"
              data-testid="pulse-bpm"
              aria-label={t('速度', 'Tempo')}
              min={minimumBpm}
              max={maximumBpm}
              step={1}
              value={bpm}
              onChange={(e) => {
                player.select(step)
                tempo(e.target.valueAsNumber)
              }}
            />
            <span>
              <b>{bpm}</b> BPM
            </span>
          </label>
        </div>
        <div className="pulse-arrange">
          <label>
            <ListMusic />
            <select
              data-testid="pulse-preset"
              aria-label={t('节奏预设', 'Pattern preset')}
              value={selectedPreset}
              disabled={busy || !initial}
              onChange={(e) => edit(presets[Number(e.target.value)].words, 0)}
            >
              <option value="-1" disabled>
                {t('自定义', 'Custom')}
              </option>
              {presets.map(({ name }, i) => (
                <option key={i} value={i}>
                  {t(name[0], name[1])}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={busy || !words}
            onClick={() =>
              edit(
                words?.map((w) => w & 0xff00),
                0,
              )
            }
          >
            <Eraser />
            {t('清空', 'Clear')}
          </button>
          <button disabled={busy || !changed} onClick={() => edit(undefined, 0)}>
            <Undo2 />
            {t('还原', 'Revert')}
          </button>
        </div>
      </div>

      <div className="pulse-monitor">
        <div className="pulse-where">
          <b>
            {two(step + 1)} <small>/ 16</small>
          </b>
          <span>{trigger && trace ? scaleInfo(trace.timescale).format(trigger.time) : '—'}</span>
        </div>
        <div className="pulse-scope" data-signal={!!pcm}>
          <Envelope pcm={pcm} />
          <div ref={player.pointer} hidden={!pcm} />
        </div>
        <div className="pulse-output">
          <div>
            <span>LED [7:0]</span>
            <b data-testid="pulse-led" data-value={led}>
              {led}
            </b>
          </div>
          <div className="pulse-lights" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => (
              <i
                key={i}
                data-on={!!(trigger && trigger.led & (128 >> i))}
                style={{ '--lamp': i < 2 ? '#f2f7ff' : colors[7 - i] } as CSSProperties}
              />
            ))}
          </div>
        </div>
      </div>

      {words && (
        <div className="pulse-grid" data-half={Math.floor(step / 8)} data-playing={playing}>
          <div className="pulse-pages">
            {[0, 8].map((i) => (
              <button key={i} aria-pressed={step >= i && step < i + 8} onClick={() => select(i)}>
                {t('步骤', 'Steps')} {two(i + 1)} – {two(i + 8)}
              </button>
            ))}
          </div>
          <div className="pulse-row pulse-ruler">
            <span>{t('步号', 'Step')}</span>
            {words.map((_, i) => (
              <button
                key={i}
                data-testid={'pulse-step-' + i}
                onClick={() => select(i)}
                aria-pressed={step === i}
              >
                {two(i + 1)}
              </button>
            ))}
          </div>
          {lanes.map(([zh, en], lane) => {
            const Icon = icons[lane]
            const bit = 1 << lane
            return (
              <div
                key={en}
                className="pulse-row pulse-track"
                style={{ '--tone': colors[lane] } as CSSProperties}
              >
                <span data-on={!!(trigger && trigger.gates & bit)}>
                  <Icon />
                  {t(zh, en)}
                </span>
                {words.map((word, i) => (
                  <button
                    className="pulse-pad"
                    key={i}
                    aria-label={t(zh + ' · 第 ' + (i + 1) + ' 步', en + ' · Step ' + (i + 1))}
                    aria-pressed={!!(word & bit)}
                    data-current={step === i}
                    data-testid={'pulse-cell-' + lane + '-' + i}
                    disabled={busy}
                    onClick={() =>
                      edit(
                        words.map((v, j) => (j === i ? v ^ bit : v)),
                        i,
                      )
                    }
                  />
                ))}
              </div>
            )
          })}
          <div className="pulse-row pulse-notes">
            <span title={t('贝斯与琴音共用音高', 'Shared pitch for bass and keys')}>
              <Music2 />
              {t('音高', 'Pitch')}
            </span>
            {words.map((word, i) => (
              <select
                key={i}
                aria-label={t('第 ' + (i + 1) + ' 步音高', 'Pitch on step ' + (i + 1))}
                data-used={!!(word & 48)}
                disabled={busy}
                value={word >> 8}
                onChange={(e) =>
                  edit(
                    words.map((v, j) => (j === i ? (v & 63) | (Number(e.target.value) << 8) : v)),
                    i,
                  )
                }
              >
                {notes}
              </select>
            ))}
          </div>
        </div>
      )}

      <div className="pulse-bottom">
        <div className="pulse-status" role="status" data-testid="pulse-status" data-state={state}>
          {state === 'error' || player.failed ? <CircleAlert /> : <i />}
          <span>{message()}</span>
        </div>
        <div className="pulse-actions">
          <button
            data-testid="pulse-share"
            title={
              share?.portable
                ? t(
                    '无需联网即可生成在线链接，打开链接时需要联网。',
                    'Generate an online link offline. Opening it requires internet access.',
                  )
                : undefined
            }
            disabled={!words || busy}
            aria-pressed={sharing}
            onClick={() => setSharing(!sharing)}
          >
            <Link2 />
            {share?.portable ? t('在线链接', 'Online link') : t('分享', 'Share')}
          </button>
          <button
            onClick={() => {
              player.select(step)
              close()
            }}
          >
            <FileCode2 />
            {t('代码', 'Code')}
          </button>
          <button
            data-testid="pulse-seek"
            disabled={!trigger}
            onClick={() => {
              player.select(step)
              if (trigger) seek(trigger.time)
            }}
          >
            <Waves />
            {t('波形', 'Trace')}
          </button>
          <button
            data-testid="pulse-wav"
            disabled={!pcm}
            title={t('导出一小节音频', 'Export one bar of audio')}
            onClick={() => pcm && saveFile('pulse-' + bpm + 'bpm.wav', encodeWav(pcm), 'audio/wav')}
          >
            <Download /> WAV
          </button>
          <button
            data-testid="pulse-apply"
            className={bar ? 'outline' : 'primary'}
            disabled={busy || !initial}
            onClick={submit}
          >
            <Cpu />
            {changed ? t('写入并仿真', 'Apply & run') : t('仿真', 'Simulate')}
          </button>
        </div>
      </div>
      {sharing && share && (
        <div className="pulse-share">
          <span>
            {share.portable &&
              t(
                '在线链接可离线生成，打开链接时需要联网。',
                'This online link is generated locally. Opening it requires internet access. ',
              )}
            {t(
              '链接只含当前 16 步乐谱和速度，接收方使用内置电路。',
              'The link includes only these 16 steps and tempo. It uses the built-in circuit.',
            )}
          </span>
          <input
            data-testid="pulse-link"
            aria-label={t('乐谱链接', 'Pattern link')}
            value={share.href}
            readOnly
            onFocus={(e) => e.target.select()}
          />
          <button
            className="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(share.href)
                mark(true)
              } catch {
                document.querySelector<HTMLInputElement>('[data-testid=pulse-link]')?.select()
              }
            }}
          >
            {copied ? t('已复制', 'Copied') : t('复制', 'Copy')}
          </button>
        </div>
      )}
    </div>
  )
}
