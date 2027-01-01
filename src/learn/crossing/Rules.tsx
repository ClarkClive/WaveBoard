import { ArrowDownRight, ArrowUpRight, Lightbulb, RotateCcw, Undo2 } from 'lucide-react'
import { gateLine, transitionLine } from './circuit.ts'
import { StateDot } from './Trip.tsx'
import {
  names,
  transition,
  output,
  type Cell,
  type Level,
  type State,
  type Wiring,
  type Frame,
} from './model.ts'
import type { T } from '../../model.ts'

type Props = {
  level: Level
  index: number
  t: T
  wiring: Wiring
  current?: Frame
  failed?: Cell
  change: (cell: Cell, value: Wiring[Cell]) => void
  hint: boolean
  showHint: () => void
  undo?: () => void
  reset: () => void
  busy: boolean
}
export function CodeStep({
  level,
  wiring,
  t,
  current: f,
}: Pick<Props, 'level' | 'wiring' | 't' | 'current'>) {
  const state = f?.state ?? 'OPEN'
  const gate = output(wiring, state).down
  return (
    <details className="cr-rtl" data-testid="crossing-code">
      <summary>{t('这一拍的 Verilog', 'Verilog for this beat')}</summary>
      <p>
        {f
          ? t(
              `从${t(...names[f.from])}（${f.from}）出发。传感器为 ${f.sensor}，选${f.sensor ? '问号' : '冒号'}之后的 ${state}，上升沿进入${t(...names[state])}。`,
              `In ${f.from}, sensor = ${f.sensor} chooses the value after ${f.sensor ? '?' : ':'}. The rising edge moves to ${state}.`,
            )
          : t(
              '第一拍之前，复位信号 rst 把状态设为放行。',
              'Before beat one, the reset input rst puts the crossing in OPEN.',
            )}
      </p>
      <code>{f ? transitionLine(level, wiring, f.from) : 'if (rst) state <= OPEN;'}</code>
      <p>
        {t(
          `此时 gate_down = ${gate}，栏杆${gate ? '落下' : '抬起'}。`,
          `Now gate_down = ${gate}, so the gate is ${gate ? 'down' : 'up'}.`,
        )}
      </p>
      <code>{gateLine(level, wiring)}</code>
    </details>
  )
}

export function Rules({
  t,
  index,
  level,
  wiring,
  current,
  change,
  failed,
  hint,
  showHint,
  undo,
  reset,
  busy,
}: Props) {
  const gates = index === 0
  const signal = (s: State) => t(...names[s])
  const marked = current
    ? gates
      ? `gate-${current.state}`
      : `${current.from}-${current.sensor}`
    : undefined
  const resetLabel = t('恢复初始规则和时序', 'Restore original rules and trip')
  const undoLabel = t('撤销上次编辑', 'Undo last edit')
  return (
    <>
      <header className="cr-brief">
        <div className="cr-tools">
          <span>{t(`第 ${index + 1} 关`, `Level ${index + 1}`)}</span>
          <button
            type="button"
            aria-label={undoLabel}
            title={undoLabel}
            data-testid="crossing-undo"
            onClick={undo}
            disabled={!undo || busy}
          >
            <Undo2 />
          </button>
          <button
            type="button"
            aria-label={resetLabel}
            title={resetLabel}
            data-testid="crossing-reset"
            onClick={reset}
            disabled={busy}
          >
            <RotateCcw />
          </button>
          <button type="button" data-testid="crossing-hint" aria-expanded={hint} onClick={showHint}>
            <Lightbulb />
            {t('提示', 'Hint')}
          </button>
        </div>
        <h2>{t(...level.title)}</h2>
        <p>{t(...level.task)}</p>
        {hint && <p role="note">{t(...level.hint)}</p>}
      </header>
      <div className="cr-table-wrap">
        <table
          className="cr-table"
          aria-label={gates ? t('输出表', 'Output table') : t('状态转移表', 'Transition table')}
        >
          <thead>
            <tr>
              <th scope="col">{t('当前状态', 'Current')}</th>
              <th scope="col">{gates ? t('信号灯', 'Signal') : t('空闲 0', 'Clear 0')}</th>
              <th scope="col">{gates ? t('栏杆动作', 'Gate') : t('有车 1', 'Train 1')}</th>
            </tr>
          </thead>
          <tbody>
            {level.states.map((s) => {
              const gate: Cell = `gate-${s}`
              const { lamp } = output(wiring, s)
              return (
                <tr key={s}>
                  <th scope="row">
                    <StateDot state={s} t={t} />
                  </th>
                  {gates ? (
                    <>
                      <td>
                        <span className="cr-light" data-lit={lamp}>
                          <i />
                          {lamp ? t('红灯', 'Red') : t('绿灯', 'Green')}
                        </span>
                      </td>
                      <td data-active={marked === gate} data-failed={failed === gate}>
                        <select
                          disabled={busy}
                          value={wiring[gate]}
                          data-testid={'crossing-' + gate}
                          aria-label={t(`${signal(s)}时的栏杆`, `Gate in ${signal(s)}`)}
                          onChange={(e) => change(gate, e.target.value === '1' ? 1 : 0)}
                        >
                          <option value="0">{t('抬起', 'Up')}</option>
                          <option value="1">{t('落下', 'Down')}</option>
                        </select>
                      </td>
                    </>
                  ) : (
                    ([0, 1] as const).map((bit) => {
                      const cell: Cell = `${s}-${bit}`
                      const target = transition(level, wiring, s, bit)
                      return (
                        <td key={cell} data-active={marked === cell} data-failed={failed === cell}>
                          {Object.hasOwn(level.initial, cell) ? (
                            <select
                              value={target}
                              disabled={busy}
                              data-testid={'crossing-' + cell}
                              aria-label={t(
                                `${signal(s)}，传感器 ${bit} 的下一状态`,
                                `Next after ${signal(s)} with sensor ${bit}`,
                              )}
                              onChange={(e) => change(cell, e.target.value as State)}
                            >
                              {level.states.map((key) => (
                                <option key={key} value={key}>
                                  {signal(key)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="cr-known">{signal(target)}</span>
                          )}
                        </td>
                      )
                    })
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
        {gates ? (
          <div className="cr-key">
            <span>
              <ArrowUpRight />
              {t('空闲 0 · 放行', 'Clear 0 · Open')}
            </span>
            <span>
              <ArrowDownRight />
              {t('有车 1 · 拦停', 'Train 1 · Stop')}
            </span>
          </div>
        ) : (
          <p>
            {t(
              '格子里是下一状态。点下拉框修改规则。',
              'Each cell is a next state. Edit the highlighted menus.',
            )}
          </p>
        )}
      </div>
    </>
  )
}
