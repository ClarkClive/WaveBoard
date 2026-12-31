import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CodeXml,
  FlaskConical,
  Lightbulb,
  LoaderCircle,
  Play,
  RotateCcw,
  Route,
  Square,
  Table2,
  Undo2,
  X,
} from 'lucide-react'
import type { T } from '../../model.ts'
import { runInputs, type Draft } from '../../studio/project.ts'
import { parseVCD } from '../../vcd.ts'
import {
  beaconDraft,
  bits,
  gates,
  levels,
  names,
  readBeacon,
  routes,
  truthTable,
  validCircuit,
  type Circuit,
  type Gate,
} from './logic.ts'
import { GateMark } from './Art.tsx'
import { Board } from './Board.tsx'
import './beacon.css'

type Play = { circuit: Circuit; row: number }
type Progress = { level: number; boards: Play[]; cleared: boolean[] }
type Result =
  | { kind: 'pass'; draft: Draft }
  | { kind: 'fail'; index: number; actual: string }
  | { kind: 'busy' | 'error' }
type Props = { t: T; finish: (level: number) => void; open: (draft: Draft) => void }
const storageKey = 'wb:learn:beacon:1'
const initial = (i: number): Play => ({ circuit: levels[i].first, row: levels[i].row })
function restore(): Progress {
  const fresh = { level: 0, boards: levels.map((_, i) => initial(i)), cleared: levels.map(() => false) }
  try {
    const reached = Number(localStorage.getItem('wb:academy:beacon'))
    if (Number.isInteger(reached) && reached > 0 && reached <= levels.length) {
      fresh.cleared.fill(true, 0, reached)
    }
    const progress = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Progress | null
    if (!progress || !Number.isInteger(progress.level) || !levels[progress.level]) return fresh
    const cleared = fresh.cleared.map((done, i) => done || progress.cleared?.[i] === true)
    const firstLocked = cleared.indexOf(false)
    if (firstLocked !== -1) cleared.fill(false, firstLocked)
    return {
      level: firstLocked === -1 ? progress.level : Math.min(progress.level, firstLocked),
      boards: levels.map((l, i) => {
        const p = progress.boards?.[i]
        if (
          !p ||
          !Number.isInteger(p.row) ||
          p.row < 0 ||
          p.row >= l.target.length ||
          !validCircuit(l, p.circuit)
        )
          return initial(i)
        const { first, last, pair } = p.circuit
        return { circuit: { first, last, pair }, row: p.row }
      }),
      cleared,
    }
  } catch {
    return fresh
  }
}
const same = (a: Circuit, b: Circuit) => a.first === b.first && a.last === b.last && a.pair === b.pair

export function Beacon({ t, finish, open }: Props) {
  const [progress, save] = useState(restore)
  const [history, setHistory] = useState<Play[]>([])
  const [slot, setSlot] = useState(0)
  const [hint, setHint] = useState(false)
  const [result, setResult] = useState<Result>()
  const game = useRef<HTMLElement>(null)
  const active = useRef<{ cancel?: () => void } | null>(null)
  const { level, boards, cleared } = progress
  const l = levels[level]
  const play = boards[level]
  const { circuit, row } = play
  const rows = truthTable(l, circuit)
  const selected = rows[row]
  const matched = rows.filter((r) => r.match).length
  const perfect = matched === rows.length
  const gate = slot === 0 ? circuit.first : circuit.last!
  const busy = result?.kind === 'busy'
  const win = result?.kind === 'pass'
  const done = cleared.every(Boolean)
  const next = cleared.findIndex((passed, i) => !passed && i > level)
  const later = next === -1 ? cleared.indexOf(false) : next
  const [a, b, z] = routes[circuit.pair].map((i) => names[i])

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(progress))
    } catch {
      /* Session-only when storage is disabled. */
    }
  }, [progress])
  useEffect(
    () => () => {
      const job = active.current
      active.current = null
      job?.cancel?.()
    },
    [],
  )

  function switchLevel(index: number) {
    if (active.current || index === level || !levels[index] || (index > 0 && !cleared[index - 1])) return
    save({ ...progress, level: index })
    setResult(undefined)
    setSlot(0)
    setHistory([])
    setHint(false)
    if ((game.current?.getBoundingClientRect().top ?? 0) < 0)
      game.current?.scrollIntoView({ block: 'start' })
  }
  function change(p: Play, undo = false) {
    if (active.current) return
    const altered = !same(p.circuit, circuit)
    if (!altered && p.row === row) return
    if (altered || result?.kind === 'fail') setResult(undefined)
    setHistory(undo ? history.slice(0, -1) : [...history.slice(-49), play])
    save({ ...progress, boards: boards.map((prev, i) => (i === level ? p : prev)) })
  }
  function flip(i: number) {
    if (l.inputs[i]) change({ ...play, row: row ^ (1 << (l.inputs.length - 1 - i)) })
  }
  function put(g: Gate) {
    change({ row, circuit: { ...circuit, [slot ? 'last' : 'first']: g } })
  }
  function pick(i: number) {
    if (l.inputs.length === 3) setSlot(i)
    else put(l.options[(l.options.indexOf(gate) + 1) % l.options.length])
  }
  function undo() {
    if (history.length) change(history[history.length - 1], true)
  }
  function reset() {
    change(initial(level))
    setSlot(0)
    setResult(undefined)
    setHint(false)
  }
  function cancel() {
    const job = active.current
    active.current = null
    job?.cancel?.()
    setResult(undefined)
  }
  async function verify() {
    if (active.current) return
    const job: { cancel?: () => void } = {}
    active.current = job
    setResult({ kind: 'busy' })
    const draft = beaconDraft(l, circuit)
    try {
      const { runHDL, stopHDL } = await import('../../simulator/icarus.ts')
      if (active.current !== job) return
      job.cancel = stopHDL
      const run = await runHDL(runInputs(draft))
      if (active.current !== job) return
      if (!run.ok || !run.vcd) throw Error('Simulation unavailable')
      const { failed, actual } = readBeacon(l, parseVCD(run.vcd))
      if (failed !== -1) {
        if (row !== failed) setHistory([...history.slice(-49), play])
        save({
          ...progress,
          boards: boards.map((prev, i) => (i === level ? { ...prev, row: failed } : prev)),
        })
        setResult({ kind: 'fail', index: failed, actual: actual[failed] })
        return
      }
      save({ ...progress, cleared: cleared.map((v, i) => i === level || v) })
      setResult({ kind: 'pass', draft })
      setHint(false)
      finish(level + 1)
    } catch {
      if (active.current === job) setResult({ kind: 'error' })
    } finally {
      if (active.current === job) active.current = null
    }
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.isComposing || active.current) return
      const el = e.target
      if (el instanceof HTMLElement && el !== document.body && !game.current?.contains(el)) return
      const key = e.key.toUpperCase()
      if (e.metaKey || e.ctrlKey) {
        if (key === 'Z' && !e.shiftKey) {
          e.preventDefault()
          undo()
        }
        return
      }
      if (names.includes(key)) flip(names.indexOf(key))
      if (/^[1-3]$/.test(key) && l.options[Number(key) - 1]) put(l.options[Number(key) - 1])
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })
  const feedback = busy
    ? t('Icarus 正在逐行仿真…', 'Simulating every row with Icarus…')
    : result?.kind === 'error'
      ? t('仿真未完成，请重试。', 'Simulation unavailable. Please try again.')
      : result?.kind === 'fail'
        ? t(
            `输入 ${bits(l, result.index)} 时，实际 ${result.actual}，目标 ${l.target[result.index]}。`,
            `At ${bits(l, result.index)}, got ${result.actual}, expected ${l.target[result.index]}.`,
          )
        : win
          ? t(`Icarus 已验证全部 ${rows.length} 种输入`, `Icarus checked all ${rows.length} inputs`)
          : perfect
            ? t('用真实 Verilog 仿真确认结果。', 'Confirm with a real Verilog simulation.')
            : t('试试拨动开关，或点击真值表中的一行。', 'Flip a switch or try a row of the truth table.')
  const heading = win
    ? done
      ? t('六关全部完成！', 'All six levels cleared!')
      : t('过关！', 'Level cleared!')
    : result?.kind === 'fail'
      ? t('发现不同的结果', 'A row didn’t match')
      : result?.kind === 'error'
        ? t('未能验证', 'Could not verify')
        : busy
          ? t('正在验证', 'Verifying')
          : perfect
            ? t('全部匹配！', 'All rows match!')
            : t(
                `还差 ${rows.length - matched} 行`,
                rows.length - matched === 1 ? 'One row to fix' : `${rows.length - matched} rows to fix`,
              )
  return (
    <section
      className="beacon-game"
      ref={game}
      data-testid="beacon"
      aria-label={t('点亮灯塔', 'Beacon Circuit')}
    >
      <div className="bc-heading">
        <h1>
          <span>
            <Lightbulb />
          </span>
          {t('点亮灯塔', 'Beacon Circuit')}
        </h1>
        <nav aria-label={t('选择关卡', 'Choose level')}>
          {levels.map((v, i) => (
            <button
              type="button"
              key={i}
              data-testid={'beacon-level-' + (i + 1)}
              className={cleared[i] ? 'done' : ''}
              disabled={busy || (i > 0 && !cleared[i - 1])}
              title={t(...v.title)}
              aria-label={
                t('第 ' + (i + 1) + ' 关', 'Level ' + (i + 1)) +
                ' · ' +
                t(...v.title) +
                (cleared[i] ? t('，已通过', ', cleared') : '')
              }
              aria-current={i === level ? 'step' : undefined}
              onClick={() => switchLevel(i)}
            >
              {cleared[i] && i !== level ? <Check /> : i + 1}
            </button>
          ))}
        </nav>
      </div>
      <div className="bc-workspace">
        <div className="bc-board">
          <div className="bc-task">
            <div>
              <h2>
                <span>{t('第 ' + (level + 1) + ' 关', 'Level ' + (level + 1))}</span>
                {t(...l.title)}
              </h2>
              <div className="bc-tools">
                <button
                  type="button"
                  data-testid="beacon-undo"
                  aria-label={t('撤销', 'Undo')}
                  title={t('撤销', 'Undo') + ' · Ctrl Z'}
                  disabled={busy || !history.length}
                  onClick={undo}
                >
                  <Undo2 />
                </button>
                <button
                  type="button"
                  data-testid="beacon-reset"
                  aria-label={t('重置本关', 'Reset level')}
                  title={t('重置本关', 'Reset level')}
                  disabled={busy}
                  onClick={reset}
                >
                  <RotateCcw />
                </button>
                <button
                  type="button"
                  data-testid="beacon-hint"
                  aria-label={t('提示', 'Hint')}
                  aria-expanded={hint}
                  onClick={() => setHint(!hint)}
                >
                  <CircleHelp />
                  <span>{t('提示', 'Hint')}</span>
                </button>
              </div>
            </div>
            <p>{t(...l.goal)}</p>
            {hint && (
              <aside role="note">
                <Lightbulb />
                {t(...l.hint)}
              </aside>
            )}
          </div>
          <fieldset disabled={busy}>
            <Board t={t} l={l} circuit={circuit} row={selected} slot={slot} flip={flip} pick={pick} />
            <div className="bc-parts">
              {circuit.last && (
                <div className="bc-patch">
                  <strong>
                    <Route />
                    {t('G1 接线', 'G1 inputs')}
                  </strong>
                  {routes.map(([x, y], i) => (
                    <button
                      key={i}
                      type="button"
                      data-testid={'beacon-pair-' + names[x] + names[y]}
                      aria-pressed={i === circuit.pair}
                      onClick={() => change({ row, circuit: { ...circuit, pair: i } })}
                    >
                      {names[x]} + {names[y]}
                    </button>
                  ))}
                </div>
              )}
              <div className="bc-choice">
                <strong>
                  {circuit.last
                    ? t('先点 G1 或 G2，再换门', 'Select G1 or G2, then a gate')
                    : t('选择逻辑门', 'Pick a gate')}
                </strong>
                <small>
                  {circuit.last
                    ? slot
                      ? 'G2 ← G1 + ' + z
                      : 'G1 ← ' + a + ' + ' + b
                    : t('点击替换 G1', 'Replace G1')}
                </small>
              </div>
              <div className="bc-bank">
                {l.options.map((g, i) => (
                  <button
                    key={g}
                    type="button"
                    data-testid={'beacon-gate-' + g}
                    aria-keyshortcuts={String(i + 1)}
                    aria-pressed={gate === g}
                    title={t(...gates[g].tip)}
                    onClick={() => put(g)}
                  >
                    <GateMark gate={g} />
                    <span>
                      {t(...gates[g].name)}
                      <small>{g}</small>
                    </span>
                    {g === gate && <Check />}
                  </button>
                ))}
              </div>
              <p className="bc-tip">
                <b>{gate}</b>
                {t(...gates[gate].tip)}
              </p>
            </div>
          </fieldset>
        </div>
        <section className="bc-table">
          <div className="bc-choice">
            <h2>
              <Table2 />
              {t('真值表', 'Truth table')}
            </h2>
            <span className={'bc-tally' + (perfect ? ' full' : '')} data-testid="beacon-count">
              {matched} / {rows.length} {t('匹配', 'match')}
            </span>
          </div>
          <p>{t('点一行，查看对应的开关和灯光。', 'Pick a row to set the switches.')}</p>
          <table>
            <thead>
              <tr>
                {l.inputs.map((_, i) => (
                  <th scope="col" key={i}>
                    {names[i]}
                  </th>
                ))}
                <th scope="col">{t('目标', 'Goal')}</th>
                <th scope="col">{t('灯光', 'Lamp')}</th>
                <th scope="col" aria-label={t('匹配', 'Match')} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={i}
                  data-testid={'beacon-row-' + i}
                  data-selected={row === i}
                  data-match={r.match}
                  onClick={() => {
                    if (!busy) change({ ...play, row: i })
                  }}
                >
                  {r.inputs.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                  <td>{r.target}</td>
                  <td>{r.output}</td>
                  <td>
                    <button
                      type="button"
                      aria-pressed={row === i}
                      disabled={busy}
                      aria-label={
                        t('输入', 'Input') +
                        ' ' +
                        bits(l, i) +
                        t('，目标 ', ', goal ') +
                        r.target +
                        t('，灯光 ', ', lamp ') +
                        r.output
                      }
                    >
                      {r.match ? <Check /> : <X />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length < 8 && (
            <div className="bc-reading">
              <strong>{t('怎么看？', 'Reading the table')}</strong>
              <p>
                {t(
                  '0 表示关，1 表示开。每行是一种开关组合。让每行的灯光都和目标相同。',
                  '0 means off and 1 means on. Each row tests one switch setting. Match the lamp to the goal in every row.',
                )}
              </p>
            </div>
          )}
        </section>
        <section
          className="bc-control"
          data-testid="beacon-result"
          data-state={result?.kind ?? (perfect ? 'ready' : 'try')}
        >
          <div role="status">
            {win ? <CircleCheck /> : busy ? <LoaderCircle className="bc-spin" /> : <FlaskConical />}
            <div>
              <strong>{heading}</strong>
              <p>{feedback}</p>
            </div>
          </div>
          <div className="bc-actions">
            {result?.kind === 'pass' ? (
              <>
                <button
                  type="button"
                  data-testid="beacon-open"
                  className={done ? 'bc-primary' : ''}
                  onClick={() => open(result.draft)}
                >
                  <CodeXml />
                  {t('打开工程', 'Open project')}
                </button>
                {!done && (
                  <button
                    type="button"
                    className="bc-primary"
                    data-testid="beacon-next"
                    onClick={() => switchLevel(later)}
                  >
                    {t('下一关', 'Next level')}
                    <ArrowRight />
                  </button>
                )}
              </>
            ) : busy ? (
              <button type="button" data-testid="beacon-stop" onClick={cancel}>
                <Square />
                {t('停止', 'Stop')}
              </button>
            ) : (
              <button
                type="button"
                className="bc-primary"
                data-testid="beacon-verify"
                onClick={() => void verify()}
              >
                <Play strokeWidth={2.5} />
                {t('验证电路', 'Verify circuit')}
                <ChevronRight />
              </button>
            )}
          </div>
        </section>
      </div>
    </section>
  )
}
