import type { T } from '../../model.ts'
import { Lightbulb, LightbulbOff } from 'lucide-react'
import { GateMark, Lighthouse } from './Art.tsx'
import { gates, names, routes, type Circuit, type Level, type Reading } from './logic.ts'

function Cable({ path, high, lamp = false }: { path: string; high: number; lamp?: boolean }) {
  return (
    <g className={'bc-line' + (high ? ' active' : '') + (lamp ? ' lamp' : '')}>
      <path className="bc-track" d={path} />
      <path d={path} />
      {high === 1 && <path className="bc-flow" d={path} />}
    </g>
  )
}

type Props = {
  t: T
  l: Level
  circuit: Circuit
  row: Reading
  slot: number
  flip: (n: number) => void
  pick: (n: number) => void
}
export function Board({ t, l, circuit, row, slot, flip, pick }: Props) {
  const count = l.inputs.length
  const order = routes[circuit.pair].slice(0, count)
  const positions = count === 1 ? [50] : count === 2 ? [26, 74] : [17, 50, 83]
  const [a, b, c] = order.map((i) => row.inputs[i])
  const spot = (n: number) => (n === 1 ? [77, 50] : count === 3 ? [45, 32] : [57, 50])
  const sense = (input: string, fallback: boolean) => {
    const i = l.inputs.findIndex(([, en]) => en === input)
    return i === -1 ? fallback : row.inputs[i] === 1
  }
  const night = sense('Night', !sense('Day', false))
  const lit = !!row.output
  return (
    <div className="bc-stage">
      <div className={'bc-wiring bc-n' + count}>
        <svg className="bc-wires" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {count === 1 ? (
            <Cable high={a} path="M15 50H57" />
          ) : count === 2 ? (
            <>
              <Cable high={a} path="M15 26H33Q35 26 35 30V38Q35 42 37 42H57" />
              <Cable high={b} path="M15 74H33Q35 74 35 70V62Q35 58 37 58H57" />
            </>
          ) : (
            <>
              <Cable high={a} path="M15 17H28Q30 17 30 21Q30 24 32 24H45" />
              <Cable high={b} path="M15 50H28Q30 50 30 46V44Q30 40 32 40H45" />
              <Cable high={c} path="M15 83H60Q62 83 62 79V62Q62 58 64 58H77" />
              <Cable high={row.first} path="M45 32H59Q61 32 61 36V38Q61 42 63 42H77" />
            </>
          )}
          <Cable high={row.output} lamp path={count === 3 ? 'M77 50H100' : 'M57 50H100'} />
        </svg>
        {order.map((i, n) => {
          const on = row.inputs[i] === 1
          return (
            <button
              type="button"
              key={i}
              role="switch"
              aria-label={names[i] + ' · ' + t(...l.inputs[i])}
              aria-checked={on}
              className="bc-switch"
              aria-keyshortcuts={names[i]}
              data-testid={'beacon-switch-' + names[i]}
              style={{ top: positions[n] + '%' }}
              onClick={() => flip(i)}
            >
              <span>
                <b>{names[i]}</b>
                {t(...l.inputs[i])}
              </span>
              <span className="bc-rocker">
                <i />
                {Number(on)}
              </span>
              <i className={'bc-pin' + (on ? ' high' : '')} />
            </button>
          )
        })}
        {[circuit.first, circuit.last].map((g, i) => {
          if (!g) return null
          const [x, y] = spot(i)
          const label = t(...gates[g].name)
          const act = count === 3 ? t('选择', 'Select') : t('切换', 'Change')
          return (
            <button
              type="button"
              key={i}
              className="bc-socket"
              data-testid={'beacon-slot-' + (i + 1)}
              aria-label={act + ' G' + (i + 1) + ' · ' + label}
              aria-pressed={slot === i}
              title={act + ' G' + (i + 1) + ' · ' + label}
              style={{ left: x + '%', top: y + '%' }}
              onClick={() => pick(i)}
            >
              <span>G{i + 1}</span>
              <GateMark gate={g} />
              <strong>{g}</strong>
              {count === 1 ? (
                <i className={'bc-pin in' + (a ? ' high' : '')} />
              ) : (
                <>
                  <i className={'bc-pin in upper' + ((i ? row.first : a) ? ' high' : '')} />
                  <i className={'bc-pin in lower' + ((i ? c : b) ? ' high' : '')} />
                </>
              )}
              <i className={'bc-pin' + ((i ? row.output : row.first) ? ' high' : '')} />
            </button>
          )
        })}
        <span className={'bc-out' + (lit ? ' high' : '')} data-testid="beacon-output" aria-hidden="true">
          {row.output}
        </span>
      </div>
      <div className="bc-scene" data-testid="beacon-scene" data-lit={lit}>
        <Lighthouse on={lit} night={night} fog={sense('Fog', false)} ship={sense('Ship', true)} />
        <span className="bc-lamp" role="status">
          {lit ? <Lightbulb /> : <LightbulbOff />}
          {lit ? t('灯亮', 'Light on') : t('灯灭', 'Light off')}
        </span>
      </div>
    </div>
  )
}
