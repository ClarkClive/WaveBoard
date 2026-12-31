import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleCheck,
  Clock3,
  Flag,
  Lightbulb,
  LoaderCircle,
  LockKeyhole,
  PackageOpen,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  StepForward,
  Undo2,
  X,
} from 'lucide-react'
import type { T } from '../../model.ts'
import type { Draft } from '../../studio/project.ts'
import { verifyCourier } from './circuit.ts'
import {
  levels,
  matches,
  simulate,
  toggle,
  validSchedule,
  type Frame,
  type Lane,
  type Level,
  type Schedule,
} from './model.ts'
import { Parcel, Scene } from './Scene.tsx'
import './courier.css'

type Props = { t: T; finish: (level: number) => void; open: (draft: Draft) => void }
type Verification = Awaited<ReturnType<typeof verifyCourier>>
type Saved = { index: number; done: number; plans: Schedule[] }
const key = 'wb:learn:courier:v1'

function restore(): Saved {
  const saved = { index: 0, done: 0, plans: levels.map((l) => l.initial) }
  try {
    const done = Number(localStorage.getItem('wb:academy:courier'))
    if (Number.isInteger(done) && done >= 0 && done <= levels.length) saved.done = done
    const raw = localStorage.getItem(key)
    if (!raw) return saved
    const data = JSON.parse(raw)
    if (
      Number.isInteger(data?.index) &&
      data.index >= 0 &&
      data.index < levels.length &&
      data.index <= saved.done
    )
      saved.index = data.index
    if (Array.isArray(data?.plans))
      saved.plans = levels.map((level, i) =>
        validSchedule(level, data.plans[i]) ? data.plans[i] : level.initial,
      )
  } catch {
    /* Progress stays available for this page session. */
  }
  return saved
}

export function Courier({ t, finish, open }: Props) {
  const [{ index, done, plans }, set] = useState(restore)
  const [busy, running] = useState(false)
  const level = levels[index]
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ index, plans }))
    } catch {
      /* Storage is optional. */
    }
  }, [index, plans])
  function visit(n: number) {
    if (!busy && n >= 0 && n <= done && n < levels.length) set((prev) => ({ ...prev, index: n }))
  }
  return (
    <div className="courier-game" data-testid="courier-game" data-level={index + 1}>
      <div className="cc-heading">
        <h1>
          <span>
            <Clock3 />
          </span>
          {t('时钟快递', 'Clock Courier')}
        </h1>
        <div className="cc-levels" role="group" aria-label={t('选择关卡', 'Choose a level')}>
          {levels.map((course, i) => {
            const name = t('第 ' + (i + 1) + ' 关', 'Level ' + (i + 1)) + ' · ' + t(...course.title)
            return (
              <button
                key={i}
                data-testid={'courier-level-' + (i + 1)}
                aria-label={name}
                title={i > done ? t('先通过上一关', 'Finish the previous level') : name}
                aria-current={i === index ? 'step' : undefined}
                data-done={i < done}
                disabled={busy || i > done}
                onClick={() => visit(i)}
              >
                {i > done ? <LockKeyhole /> : i < done && i !== index ? <Check /> : i + 1}
              </button>
            )
          })}
        </div>
      </div>
      <Challenge
        key={index}
        {...{ t, open, busy, running, level, index }}
        plan={plans[index]}
        change={(value) =>
          set((prev) => ({ ...prev, plans: prev.plans.map((p, i) => (i === index ? value : p)) }))
        }
        clear={() => {
          const n = index + 1
          set((prev) => ({ ...prev, done: Math.max(n, prev.done) }))
          finish(n)
        }}
        advance={() => visit((index + 1) % levels.length)}
      />
    </div>
  )
}

function explain(level: Level, t: T, f?: Frame) {
  if (!f)
    return t(
      '发车前，每一站都是空的。点「走一拍」看看第一个 ↑。',
      'All stops start empty. Press Step to see the first ↑.',
    )
  if (f.reset)
    return (
      t('RST 为 1，所有站同时变成 0。', 'RST is 1. Every stop clears to 0.') +
      (!f.enable ? t('即使 EN 为 0 也一样。', ' Even with EN at 0.') : '')
    )
  const last = 'Q' + level.stages
  if (!f.enable)
    return t(
      'EN 为 0，整条带子暂停。' + last + ' 仍是 ' + f.output + '，D 没有进站。',
      'EN is 0. ' + last + ' stays at ' + f.output + ' and no new parcel enters.',
    )
  if (level.lanes.includes('late'))
    return t(
      '↑ 时 D 是 ' + f.data + '。2 ns 后 D 是 ' + f.late + '，Q1 仍是 ' + f.after + '。',
      'At ↑, D is ' + f.data + '. After 2 ns, D is ' + f.late + ' but Q1 stays at ' + f.after + '.',
    )
  if (level.stages === 1)
    return t(
      '↑ 到了，Q1 记住 D 的值 ' + f.data + '，一直保持到下一拍。',
      'At ↑, Q1 stores ' + f.data + ' from D and keeps it until the next beat.',
    )
  const previous = 'Q' + (level.stages - 1)
  return t(
    'Q1 收到 ' + f.data + '，' + last + ' 同时收到 ' + previous + ' 原来的值 ' + f.output + '。',
    'Q1 takes ' +
      f.data +
      '. At the same time ' +
      last +
      ' takes the old ' +
      previous +
      ' value, ' +
      f.output +
      '.',
  )
}

type ChallengeProps = {
  t: T
  open: Props['open']
  index: number
  level: Level
  plan: Schedule
  change: (p: Schedule) => void
  busy: boolean
  running: (v: boolean) => void
  advance: () => void
  clear: () => void
}
function Challenge({
  t,
  open,
  index,
  level,
  plan,
  change,
  busy,
  running,
  advance,
  clear,
}: ChallengeProps) {
  const [tick, move] = useState(0)
  const [playing, play] = useState(false)
  const [hint, showHint] = useState(false)
  const [undo, remember] = useState<{ plan: Schedule; tick: number }[]>([])
  const [verified, verify] = useState<Verification>()
  const [error, warn] = useState('')
  const request = useRef<AbortController | undefined>(undefined)
  const n = level.target.length
  const frames = verified?.frames ?? simulate(level, plan)
  const current = frames[tick - 1]
  const score = matches(level, frames)
  const solved = !!verified?.solved

  useEffect(() => {
    const pause = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', pause)
    return () => {
      request.current?.abort()
      document.removeEventListener('visibilitychange', pause)
    }
  }, [])
  useEffect(() => {
    if (!playing) return
    if (tick >= n) {
      play(false)
      return
    }
    const timer = window.setTimeout(() => move(tick + 1), 980)
    return () => window.clearTimeout(timer)
  }, [playing, tick, n])

  function inspect(i: number) {
    play(false)
    move(i)
  }
  function update(next: Schedule, at: number) {
    if (busy) return
    inspect(at)
    warn('')
    verify(undefined)
    change(next)
  }
  function edit(next: Schedule, at: number) {
    if (busy || next === plan) return
    remember((history) => [...history.slice(-47), { plan, tick }])
    update(next, at)
  }
  function revert() {
    const last = undo.at(-1)
    if (!last || busy) return
    remember(undo.slice(0, -1))
    update(last.plan, last.tick)
  }
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault()
      revert()
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const row = (e.target as HTMLElement).closest('.cc-row')
    if (!row) return
    const buttons = [...row.querySelectorAll('button:not(:disabled)')]
    const from = buttons.indexOf(e.target as HTMLElement)
    if (from < 0) return
    e.preventDefault()
    const next = buttons[from + (e.key === 'ArrowLeft' ? -1 : 1)] as HTMLButtonElement | undefined
    next?.focus()
  }
  async function check() {
    if (busy || request.current) return
    const controller = new AbortController()
    request.current = controller
    play(false)
    running(true)
    warn('')
    verify(undefined)
    try {
      const result = await verifyCourier(level, plan, controller.signal)
      if (controller.signal.aborted) return
      verify(result)
      move(result.wrong < 0 ? n : result.wrong + 1)
      if (result.solved) clear()
    } catch (e) {
      if (!controller.signal.aborted) warn(e instanceof Error ? e.message : String(e))
    } finally {
      request.current = undefined
      if (!controller.signal.aborted) running(false)
    }
  }
  const goal = level.target
  const feedback = () => {
    if (busy) return t('Icarus 正在逐拍核对电路…', 'Icarus is checking the circuit…')
    if (solved)
      return index === levels.length - 1
        ? t('六关全部送达！', 'All six routes complete!')
        : t('验收通过，下一关已解锁！', 'Verified! Next level unlocked.')
    if (verified && verified.wrong >= 0) {
      const i = verified.wrong
      return t(
        '第 ' + (i + 1) + ' 拍要 ' + goal[i] + '，末站却是 ' + frames[i].output + '。',
        'Beat ' + (i + 1) + ' needs ' + goal[i] + ', but the last stop reads ' + frames[i].output + '.',
      )
    }
    if (!score.final && score.hits === n)
      return t('末站都对了，再检查三站的收工状态。', 'Now check the final state of all three stops.')
    if (score.solved) return t('预测全部匹配，送去电路验收吧！', 'Looks good. Check the circuit!')
    return t('让末站每一拍都和目标一致。', 'Match the last stop to each target.')
  }
  return (
    <div className="cc-body" onKeyDown={keys}>
      <section className="cc-board">
        <div className="cc-animation">
          <Scene
            t={t}
            level={index + 1}
            count={level.stages}
            tick={tick}
            frame={current}
            input={current?.data ?? plan.data[0]}
            playing={playing}
            celebrate={solved}
          />
          <div className="cc-controls">
            <button
              data-testid="courier-rewind"
              disabled={busy || !tick}
              onClick={() => inspect(0)}
              aria-label={t('回到起点', 'Rewind')}
              title={t('回到起点', 'Rewind')}
            >
              <SkipBack />
            </button>
            <button
              className="cc-play"
              data-testid="courier-play"
              disabled={busy}
              aria-pressed={playing}
              onClick={() => {
                if (playing) {
                  play(false)
                  return
                }
                move(tick >= n ? 1 : tick + 1)
                play(true)
              }}
            >
              {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
              {playing ? t('暂停', 'Pause') : t('播放', 'Play')}
            </button>
            <button
              className="cc-step"
              data-testid="courier-step"
              disabled={busy}
              onClick={() => inspect(tick >= n ? 1 : tick + 1)}
            >
              <StepForward />
              {t('走一拍', 'Step')}
            </button>
            <div className="cc-position" data-testid="courier-phase" data-tick={tick}>
              <b>{tick ? t('第 ' + tick + ' 拍', 'Beat ' + tick) : t('起点', 'Start')}</b>
              <span>{current ? current.edge + ' ns' : '—'}</span>
            </div>
          </div>
        </div>
        <div className="cc-mission">
          <div className="cc-topic">
            <span>
              {t('第 ' + (index + 1) + ' 关', 'Level ' + (index + 1))} · {t(...level.topic)}
            </span>
            <button data-testid="courier-hint" aria-pressed={hint} onClick={() => showHint(!hint)}>
              <Lightbulb />
              {hint ? t('收起', 'Hide') : t('提示', 'Hint')}
            </button>
          </div>
          <h2>{t(...level.title)}</h2>
          <p>{t(...level.lesson)}</p>
          <div className="cc-guide" data-hint={hint}>
            {hint ? <Lightbulb /> : <Activity />}
            <span>{hint ? t(...level.hint) : explain(level, t, current)}</span>
          </div>
        </div>
      </section>
      <section className="cc-schedule">
        <div className="cc-sheet-head">
          <h2>{t('发货单', 'Schedule')}</h2>
          <span>{t('1 有包裹 · 0 空位', '1 box · 0 gap')}</span>
          <button
            data-testid="courier-undo"
            disabled={busy || !undo.length}
            onClick={revert}
            title={t('撤销上次编辑', 'Undo last edit')}
          >
            <Undo2 />
            {t('撤销', 'Undo')}
          </button>
          <button
            data-testid="courier-reset"
            disabled={busy || level.editable.every((k) => plan[k] === level.initial[k])}
            onClick={() => edit(level.initial, 0)}
          >
            <RotateCcw />
            {t('重来', 'Reset')}
          </button>
        </div>
        <div className="cc-matrix" style={{ '--ticks': n } as CSSProperties}>
          <div className="cc-row cc-clock">
            <span className="cc-label">
              <Activity />
              {t('时钟', 'Clock')}
            </span>
            {frames.map((f, i) => (
              <button
                key={i}
                disabled={busy}
                data-testid={'courier-tick-' + i}
                aria-label={
                  t('第 ' + (i + 1) + ' 拍上升沿', 'Beat ' + (i + 1) + ' rising edge') +
                  ' · ' +
                  f.edge +
                  ' ns'
                }
                aria-pressed={i + 1 === tick}
                title={f.edge + ' ns'}
                onClick={() => inspect(i + 1)}
              >
                <svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M0 8V26H50V8H100" />
                  <path d="M50 26V8M45 13L50 8L55 13" />
                </svg>
                <b>{i + 1}</b>
              </button>
            ))}
          </div>
          {level.lanes.map((lane) => (
            <Controls key={lane} {...{ level, plan, lane, t, tick, busy, edit }} />
          ))}
          <div
            className="cc-row cc-scans"
            data-testid="courier-output"
            data-value={frames.map((f) => f.output).join('')}
          >
            <span className="cc-label">
              <PackageOpen />
              {verified
                ? 'Q' + level.stages
                : t('预测 Q' + level.stages, 'Q' + level.stages + ' preview')}
            </span>
            {frames.map((f, i) => {
              const good = f.output === goal[i]
              return (
                <span
                  key={i}
                  data-match={good}
                  data-active={i + 1 === tick}
                  aria-label={
                    t('末站', 'Output') +
                    ' ' +
                    f.output +
                    ' · ' +
                    (good ? t('匹配', 'Match') : t('不匹配', 'Mismatch'))
                  }
                >
                  {f.output}
                  {good ? <Check /> : <X />}
                </span>
              )
            })}
          </div>
          <div className="cc-row cc-target" data-testid="courier-target">
            <span className="cc-label">
              <Flag />
              {t('目标', 'Target')}
            </span>
            {[...goal].map((bit, i) => (
              <span key={i} data-active={i + 1 === tick}>
                {bit}
              </span>
            ))}
          </div>
        </div>
        {level.final && (
          <div className="cc-final" data-match={score.final}>
            {t('收工时 Q1 · Q2 · Q3', 'Final Q1 · Q2 · Q3')} <code>{frames.at(-1)?.after}</code>
            <ArrowRight />
            {t('目标', 'Target')} <code>{level.final}</code>
            {score.final ? <Check /> : <X />}
          </div>
        )}
        <div
          className="cc-verdict"
          data-state={solved ? 'solved' : busy ? 'busy' : verified ? 'retry' : 'preview'}
          data-testid="courier-status"
        >
          <div className="cc-message" role="status">
            {solved ? (
              <CircleCheck />
            ) : (
              <b>
                {score.hits} / {n}
              </b>
            )}
            <span>
              {feedback()}
              {verified && <small>Icarus Verilog · {t('实测', 'Simulated')}</small>}
            </span>
          </div>
          <div className="cc-actions">
            {solved && verified ? (
              <>
                <button
                  className="cc-open"
                  data-testid="courier-open"
                  onClick={() => open(verified.draft)}
                >
                  {t('看电路', 'Open RTL')}
                  <ArrowUpRight />
                </button>
                <button className="cc-submit" data-testid="courier-next" onClick={advance}>
                  {index === levels.length - 1 ? t('回第一关', 'Level 1') : t('下一关', 'Next level')}
                  <ArrowRight />
                </button>
              </>
            ) : (
              <button disabled={busy} className="cc-submit" data-testid="courier-verify" onClick={check}>
                {busy ? <LoaderCircle className="cc-loading" /> : <ShieldCheck />}
                {busy ? t('验收中', 'Checking') : t('送去验收', 'Check run')}
              </button>
            )}
          </div>
        </div>
        {error && (
          <div role="alert" className="cc-error">
            {t('未完成电路验收，请重试。', 'Could not verify the circuit. Please retry.')}{' '}
            <code>{error.slice(0, 450)}</code>
          </div>
        )}
      </section>
    </div>
  )
}

function Controls({
  level,
  plan,
  lane,
  t,
  tick,
  busy,
  edit,
}: {
  level: Level
  plan: Schedule
  lane: Lane
  t: T
  tick: number
  busy: boolean
  edit: (next: Schedule, at: number) => void
}) {
  const editable = level.editable.includes(lane)
  const label = {
    data: level.lanes.includes('late') ? 'D ↑' : t('装货 D', 'Load D'),
    late: 'D +2 ns',
    enable: t('使能 EN', 'Run EN'),
    reset: t('复位 RST', 'Reset RST'),
  }[lane]
  const compact = {
    data: level.lanes.includes('late') ? 'D ↑' : 'D',
    late: 'D +2',
    enable: 'EN',
    reset: 'RST',
  }[lane]
  return (
    <div className="cc-row cc-lane" data-lane={lane} role="group" aria-label={label}>
      <span className="cc-label">
        {editable ? <i /> : <LockKeyhole />}
        <span>{label}</span>
        <small>{compact}</small>
      </span>
      {[...plan[lane]].map((bit, i) => {
        const on = bit === '1'
        const name = t('第 ' + (i + 1) + ' 拍', 'Beat ' + (i + 1)) + ' · ' + label + ' · ' + bit
        return (
          <button
            key={i}
            className="cc-cell"
            data-testid={'courier-cell-' + lane + '-' + i}
            data-active={tick === i + 1}
            data-fixed={!editable}
            disabled={!editable || busy}
            aria-label={name}
            aria-pressed={on}
            title={name}
            onClick={() => edit(toggle(level, plan, lane, i), i + 1)}
          >
            {on && (lane === 'data' || lane === 'late') && (
              <svg viewBox="-34 -63 68 66" className="cc-parcel" aria-hidden="true">
                <Parcel small />
              </svg>
            )}
            {lane === 'enable' && (on ? <Play /> : <Pause />)}
            {lane === 'reset' && on && <RotateCcw />}
            {bit}
          </button>
        )
      })}
    </div>
  )
}
