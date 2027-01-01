import { ArrowRight, ChevronsLeft, Pause, Play, RotateCcw, StepForward, TrainFront } from 'lucide-react'
import { CrossingArt } from './Scene.tsx'
import { names, output, type Frame, type State, type Wiring } from './model.ts'
import type { T } from '../../model.ts'

type Props = {
  t: T
  wiring: Wiring
  frames: Frame[]
  tick: number
  playing: boolean
  counter: boolean
  locked: boolean
  seek: (index: number) => void
  toggle: () => void
  flip: (index: number) => void
  restore?: () => void
}

// The train is illustrative. Input 1 means it is in the approach zone.
// A fresh rising sensor starts another arrival from the left.
function trainAt(frames: Frame[], tick: number) {
  const passed = frames.slice(0, tick)
  const before = passed.map((f) => f.sensor).join('')
  const start = before.lastIndexOf('0') + 1
  const since = before.length - start
  const arrived = before.includes('1')
  if (!arrived) return { front: 150, key: 0 }
  const trips = before.split(/1+/).length - 2
  if (!since) return { front: 1062, key: trips }
  return { front: Math.min(610, 173 + (since - 1) * 174), key: trips }
}

export function StateDot({ state, t }: { state: State; t: T }) {
  return (
    <b className="cr-dot" data-stage={state}>
      {t(...names[state])}
    </b>
  )
}
export function Trip({
  t,
  wiring,
  frames,
  tick,
  playing,
  counter,
  locked,
  seek,
  toggle,
  flip,
  restore,
}: Props) {
  const current = frames[tick - 1]
  const state = current?.state ?? 'OPEN'
  const { down, lamp } = output(wiring, state)
  const train = trainAt(frames, tick)
  const end = tick === frames.length
  const rewind = t('回到复位', 'Rewind to reset')
  const active = playing ? t('暂停', 'Pause') : end ? t('回放', 'Replay') : t('播放', 'Play')
  const PlayIcon = playing ? Pause : end ? RotateCcw : Play
  return (
    <section className="cr-trip" aria-label={t('列车线路', 'Train route')}>
      <div
        className="cr-stage"
        data-testid="crossing-scene"
        data-stage={state}
        data-down={down}
        data-tick={tick}
      >
        <CrossingArt down={!!down} lamp={!!lamp} front={train.front} key={train.key} preview />
        <div className="cr-overlay" data-lit={lamp}>
          <i />
          {down ? t('栏杆落下', 'Gate down') : t('栏杆抬起', 'Gate up')}
        </div>
      </div>
      <div className="cr-transport">
        <button
          title={rewind}
          aria-label={rewind}
          data-testid="crossing-rewind"
          onClick={() => seek(0)}
          disabled={locked}
        >
          <ChevronsLeft />
        </button>
        <button aria-pressed={playing} data-testid="crossing-play" onClick={toggle} disabled={locked}>
          <PlayIcon />
          {active}
        </button>
        <button data-testid="crossing-step" onClick={() => seek(tick + 1)} disabled={locked || end}>
          <StepForward />
          {t('走一拍', 'Step')}
        </button>
        <div data-testid="crossing-time">
          <b>{tick ? t(`第 ${tick} 拍`, `Beat ${tick}`) : t('复位', 'Reset')}</b>
          <code>{5 + tick * 10} ns</code>
        </div>
      </div>
      <div className="cr-strip">
        <div className="cr-caption">
          <h3>{counter ? t('最短反例', 'Shortest failing trip') : t('我的时序', 'My trip')}</h3>
          {restore ? (
            <button data-testid="crossing-swap" onClick={restore} disabled={locked}>
              {counter ? t('返回我的时序', 'Back to my trip') : t('查看最短反例', 'Show failure')}
            </button>
          ) : (
            <span>{t('点击 0 或 1 改变传感器输入', 'Tap a bit to edit the sensor input')}</span>
          )}
        </div>
        <div
          className="cr-tape"
          style={{ gridTemplateColumns: `auto repeat(${frames.length},minmax(0,1fr))` }}
        >
          <span>{t('传感器', 'Sensor')}</span>
          {frames.map((f, i) => (
            <button
              key={i}
              data-testid={'crossing-bit-' + (i + 1)}
              data-now={tick === i + 1}
              aria-label={t(
                `第 ${i + 1} 拍，${f.sensor ? '有车' : '空闲'}`,
                `Beat ${i + 1}, ${f.sensor ? 'train' : 'clear'}`,
              )}
              aria-pressed={!!f.sensor}
              disabled={locked || counter}
              onClick={() => flip(i)}
            >
              {f.sensor}
            </button>
          ))}
          <span>{t('状态', 'State')}</span>
          {frames.map((f, i) => (
            <button
              key={i}
              className="cr-seek"
              data-testid={'crossing-beat-' + (i + 1)}
              aria-label={t(
                `跳到第 ${i + 1} 拍，${names[f.state][0]}`,
                `Seek to beat ${i + 1}, ${names[f.state][1]}`,
              )}
              aria-current={tick === i + 1 ? 'step' : undefined}
              data-stage={f.state}
              disabled={locked}
              onClick={() => seek(i + 1)}
            >
              {t(...names[f.state])}
            </button>
          ))}
        </div>
        <div className="cr-readout" data-testid="crossing-path">
          {current ? (
            <>
              <StateDot state={current.from} t={t} />
              <ArrowRight />
              <span>
                {current.sensor ? <TrainFront /> : null}
                {current.sensor ? t('有车 1', 'Train 1') : t('空闲 0', 'Clear 0')}
              </span>
              <ArrowRight />
              <StateDot state={current.state} t={t} />
            </>
          ) : (
            <>
              <span>{t('复位后', 'After reset')}</span>
              <ArrowRight />
              <StateDot state="OPEN" t={t} />
            </>
          )}
        </div>
      </div>
    </section>
  )
}
