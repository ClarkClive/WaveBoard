import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  CircleAlert,
  CircleCheck,
  CodeXml,
  FlaskConical,
  LoaderCircle,
  LockKeyhole,
  Square,
  TrainFront,
} from 'lucide-react'
import { verifyCrossing } from './circuit.ts'
import {
  isWiring,
  levels,
  names,
  preview,
  validDemo,
  type Cell,
  type Counterexample,
  type Wiring,
} from './model.ts'
import { Rules, CodeStep } from './Rules.tsx'
import { Trip } from './Trip.tsx'
import type { Draft } from '../../studio/project.ts'
import type { T } from '../../model.ts'
import './crossing.css'

type Board = { wiring: Wiring; demo: string }
type Progress = { index: number; completed: number; boards: Board[] }
type Result =
  { kind: 'pass'; draft: Draft } | { kind: 'fail'; first: Counterexample } | { kind: 'busy' | 'error' }
type Props = { t: T; finish: (level: number) => void; open: (draft: Draft) => void }
const key = 'wb:learn:crossing:1'
function initial(i: number): Board {
  return { wiring: levels[i].initial, demo: levels[i].demo }
}
function restore(): Progress {
  const state: Progress = { index: 0, completed: 0, boards: levels.map((_, i) => initial(i)) }
  try {
    const reached = Number(localStorage.getItem('wb:academy:crossing'))
    if (Number.isInteger(reached) && reached > 0 && reached <= levels.length) {
      state.completed = reached
      state.index = reached % levels.length
    }
    const prior = JSON.parse(localStorage.getItem(key) ?? 'null') as Progress | null
    if (!prior || !Number.isInteger(prior.index) || !levels[prior.index]) return state
    if (
      Number.isInteger(prior.completed) &&
      prior.completed > state.completed &&
      prior.completed <= levels.length
    )
      state.completed = prior.completed
    state.index = Math.min(prior.index, state.completed)
    state.boards = levels.map((level, i) => {
      const b = prior.boards?.[i]
      return b && isWiring(level, b.wiring) && validDemo(level, b.demo)
        ? { wiring: b.wiring, demo: b.demo }
        : initial(i)
    })
  } catch {
    /* Local storage can be disabled. Keep the in-memory game. */
  }
  return state
}
function failureText(t: T, first: Counterexample) {
  const wanted = first.gateOnly
    ? first.down
      ? t('落下', 'down')
      : t('抬起', 'up')
    : t(...names[first.expected])
  const actual = first.gateOnly
    ? first.down
      ? t('抬起', 'up')
      : t('落下', 'down')
    : t(...names[first.actual])
  return t(
    `第 ${first.inputs.length} 拍应${first.gateOnly ? '' : '进入'}${wanted}，实际${first.gateOnly ? '' : '进入'}${actual}。试着修改红框里的规则。`,
    `Beat ${first.inputs.length} needs ${wanted}, got ${actual}. Try changing the outlined rule.`,
  )
}

export function Crossing({ t, finish, open }: Props) {
  const [progress, save] = useState(restore)
  const [history, remember] = useState<Board[]>([])
  const [hint, show] = useState(false)
  const [playing, play] = useState(false)
  const [tick, move] = useState(0)
  const [counter, reveal] = useState(false)
  const [result, mark] = useState<Result>()
  const game = useRef<HTMLElement>(null)
  const job = useRef<AbortController | null>(null)
  const { index, completed, boards } = progress
  const level = levels[index]
  const board = boards[index]
  const { wiring, demo } = board
  const first = result?.kind === 'fail' ? result.first : undefined
  const busy = result?.kind === 'busy'
  const passed = result?.kind === 'pass'
  const word = first && counter ? first.inputs : demo
  const frames = preview(level, wiring, word)
  const done = completed === levels.length
  const count = level.states.length * 2

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(progress))
    } catch {
      /* Session only */
    }
  }, [progress])
  useEffect(
    () => () => {
      job.current?.abort()
      job.current = null
    },
    [],
  )
  useEffect(() => {
    if (!playing) return
    if (tick >= word.length) {
      play(false)
      return
    }
    const timer = setTimeout(() => move(tick + 1), 850)
    return () => clearTimeout(timer)
  }, [playing, tick, word])
  useEffect(() => {
    const pause = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [])

  function seek(step: number) {
    play(false)
    move(Math.max(0, Math.min(step, word.length)))
  }
  function toggle() {
    if (tick === word.length) move(0)
    play(!playing)
  }
  function switchLevel(i: number) {
    if (job.current || i > completed || i === index || !levels[i]) return
    save({ ...progress, index: i })
    play(false)
    move(0)
    show(false)
    mark(undefined)
    reveal(false)
    remember([])
    if ((game.current?.getBoundingClientRect().top ?? 0) < 0)
      game.current?.scrollIntoView({ block: 'start' })
  }
  function change(b: Board, step: number, undo = false) {
    if (job.current || !isWiring(level, b.wiring) || !validDemo(level, b.demo)) return
    save({ ...progress, boards: boards.map((item, i) => (i === index ? b : item)) })
    mark(undefined)
    play(false)
    reveal(false)
    move(Math.min(step, b.demo.length))
    remember(undo ? history.slice(0, -1) : [...history.slice(-31), board])
  }
  function setCell(cell: Cell, value: Wiring[Cell]) {
    const next = { ...wiring, [cell]: value }
    const changedState = frames.findIndex(
      (f) => cell === `gate-${f.state}` || cell === `${f.from}-${f.sensor}`,
    )
    // Keep the just-edited transition visible if the player's trip contains it.
    change({ wiring: next, demo }, counter || changedState < 0 ? tick : changedState + 1)
  }
  function flip(i: number) {
    if (counter) return
    change({ demo: demo.slice(0, i) + (demo[i] === '1' ? '0' : '1') + demo.slice(i + 1), wiring }, i + 1)
  }
  function reset() {
    change(initial(index), 0)
    show(false)
  }
  function undo() {
    if (history.length) change(history.at(-1)!, tick, true)
  }
  function swap() {
    if (!first) return
    play(false)
    move(counter ? 0 : first.inputs.length)
    reveal(!counter)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || busy || !game.current) return
      if (
        e.target instanceof HTMLElement &&
        e.target !== document.body &&
        !game.current.contains(e.target)
      )
        return
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && history.length) {
        e.preventDefault()
        undo()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function cancel() {
    job.current?.abort()
    job.current = null
    mark(undefined)
  }
  async function verify() {
    if (job.current) return
    play(false)
    reveal(false)
    const controller = new AbortController()
    job.current = controller
    mark({ kind: 'busy' })
    try {
      const check = await verifyCrossing(level, wiring, demo, controller.signal)
      if (job.current !== controller) return
      if (check.first) {
        move(check.first.inputs.length)
        mark({ kind: 'fail', first: check.first })
        reveal(true)
      } else {
        mark({ kind: 'pass', draft: check.draft })
        show(false)
        save({ ...progress, completed: Math.max(completed, index + 1) })
        finish(index + 1)
      }
    } catch {
      if (job.current === controller) mark({ kind: 'error' })
    } finally {
      if (job.current === controller) job.current = null
    }
  }
  return (
    <section className="cr-game" ref={game} data-testid="crossing">
      <div className="cr-heading">
        <h1>
          <span>
            <TrainFront />
          </span>
          {t('萤火道口', 'Firefly Crossing')}
        </h1>
        <div role="group" aria-label={t('选择关卡', 'Levels')}>
          {levels.map((item, i) => {
            const label = t(`第 ${i + 1} 关 · ${item.title[0]}`, `Level ${i + 1} · ${item.title[1]}`)
            return (
              <button
                key={i}
                aria-label={label}
                title={label}
                data-testid={'crossing-level-' + (i + 1)}
                aria-current={i === index ? 'step' : undefined}
                disabled={busy || i > completed}
                data-solved={i < completed}
                onClick={() => switchLevel(i)}
              >
                {i > completed ? <LockKeyhole /> : i < completed && i !== index ? <Check /> : i + 1}
              </button>
            )
          })}
        </div>
      </div>
      <div className="cr-grid">
        <Trip
          {...{ t, wiring, frames, tick, playing, counter, seek, toggle, flip }}
          restore={first ? swap : undefined}
          locked={busy}
        />
        <section className="cr-console" aria-label={t('调整电路', 'Edit circuit')}>
          <Rules
            {...{ level, index, t, wiring, hint, busy, reset }}
            showHint={() => show(!hint)}
            current={frames[tick - 1]}
            undo={history.length ? undo : undefined}
            change={setCell}
            failed={first?.cell}
          />
          <footer className="cr-foot" data-state={result?.kind ?? 'ready'}>
            <div
              data-testid="crossing-result"
              data-state={result?.kind ?? 'ready'}
              role="status"
              aria-live="polite"
            >
              {first ? (
                <>
                  <CircleAlert />
                  <div>
                    <strong>
                      {t('最短反例', 'Shortest failure')} · <code>{first.inputs}</code>
                    </strong>
                    <p>{failureText(t, first)}</p>
                  </div>
                </>
              ) : passed ? (
                <>
                  <CircleCheck />
                  <div>
                    <strong>
                      {done
                        ? t('四关全部通过', 'All four levels complete')
                        : t('通过验收', 'Route clear')}{' '}
                      · Icarus {t(`核对了 ${count} 条转移`, `checked ${count} transitions`)}
                    </strong>
                    <p>{t(...level.lesson)}</p>
                  </div>
                </>
              ) : result?.kind === 'error' ? (
                <>
                  <CircleAlert />
                  {t(
                    '仿真未完成，请检查资源是否加载成功后重试。',
                    'Simulation incomplete. Check that the files loaded, then retry.',
                  )}
                </>
              ) : busy ? (
                <>
                  <LoaderCircle />
                  {t('正在运行 Icarus 仿真…', 'Running Icarus…')}
                </>
              ) : (
                <span>
                  {t(
                    `用 Icarus 核对你的时序和全部 ${count} 条转移。`,
                    `Check your trip and all ${count} transitions with Icarus.`,
                  )}
                </span>
              )}
            </div>
            <div className="cr-actions">
              {result?.kind === 'pass' ? (
                <>
                  <button
                    className={index === levels.length - 1 ? 'cr-primary' : ''}
                    data-testid="crossing-open"
                    onClick={() => open(result.draft)}
                  >
                    <CodeXml />
                    {t('打开工程', 'Open in Studio')}
                  </button>
                  {index < levels.length - 1 && (
                    <button
                      className="cr-primary"
                      data-testid="crossing-next"
                      onClick={() => switchLevel(index + 1)}
                    >
                      {t('下一关', 'Next level')}
                      <ArrowRight />
                    </button>
                  )}
                </>
              ) : busy ? (
                <button data-testid="crossing-cancel" onClick={cancel}>
                  <Square />
                  {t('停止', 'Stop')}
                </button>
              ) : (
                <button data-testid="crossing-verify" className="cr-primary" onClick={verify}>
                  <FlaskConical />
                  {t('运行验收', 'Verify')}
                </button>
              )}
            </div>
          </footer>
          <CodeStep key={index} {...{ level, wiring, t }} current={frames[tick - 1]} />
        </section>
      </div>
    </section>
  )
}
