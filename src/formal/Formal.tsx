import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  Download,
  FlaskConical,
  Play,
  Scale,
  Square,
  XCircle,
} from 'lucide-react'
import type { T } from '../model.ts'
import { inputFiles, saveFile, type Project } from '../studio/project.ts'
import { definitions } from '../studio/hdl.ts'
import { replayInputs } from './replay.ts'
import type { Proof, Witness } from './engine.ts'
import type { Request } from './formal.worker.ts'
import './formal.css'

type Props = {
  p: Project
  t: T
  go: (name: string, line: number) => void
  example: () => void
  reproduce?: (sw: number, key: number) => void
}
type Pair = { reference: string; candidate: string }

function WitnessView({ t, witness }: { t: T; witness: Witness }) {
  const [base, choose] = useState(10)
  const value = (bits: string) => {
    if (base === 2) return '0b' + bits
    const n = BigInt('0b' + bits)
    return base === 16
      ? '0x' +
          n
            .toString(16)
            .padStart(Math.ceil(bits.length / 4), '0')
            .toUpperCase()
      : n.toString()
  }
  return (
    <div data-testid="formal-witness" className="fm-witness">
      <div className="fm-row">
        <strong>{t('反例输入', 'Counterexample')}</strong>
        <select
          value={base}
          aria-label={t('进制', 'Radix')}
          onChange={(e) => choose(Number(e.target.value))}
        >
          <option value={10}>{t('无符号十进制', 'Unsigned decimal')}</option>
          <option value={16}>{t('十六进制', 'Hexadecimal')}</option>
          <option value={2}>{t('二进制', 'Binary')}</option>
        </select>
      </div>
      <dl>
        {Object.entries(witness.inputs).map(([name, bits]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value(bits)}</dd>
          </div>
        ))}
      </dl>
      <div className="fm-table">
        <table>
          <thead>
            <tr>
              <th>{t('输出', 'Output')}</th>
              <th>{t('参考值', 'Reference')}</th>
              <th>{t('待测值', 'Candidate')}</th>
              <th>{t('差异位数', 'Bits changed')}</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(witness.reference).map(([key, bits]) => {
              const other = witness.candidate[key]
              const n = [...bits].filter((b, i) => b !== other[i]).length
              return (
                <tr key={key} className={n ? 'fm-diff' : ''}>
                  <th scope="row">{key}</th>
                  <td>{value(bits)}</td>
                  <td>{value(other)}</td>
                  <td>
                    {n} / {bits.length}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function Formal(props: Props) {
  return <Checker key={props.p.id} {...props} />
}

function Checker({ p, t, go, example, reproduce }: Props) {
  const modules = useMemo(() => {
    const all = p.files.filter((f) => f.role === 'rtl').flatMap((f) => definitions(f.name, f.text))
    return new Map(all.map((def) => [def.module, def]))
  }, [p.files])
  const names = [...modules.keys()]
  const [chosen, choose] = useState<Pair>()
  const candidate =
    chosen && modules.has(chosen.candidate)
      ? chosen.candidate
      : modules.has(p.top)
        ? p.top
        : (names[0] ?? '')
  const others = names.filter((n) => n !== candidate)
  const reference =
    chosen && modules.has(chosen.reference)
      ? chosen.reference
      : (others.find((n) => /(^|_)(ref|gold|golden|reference)($|_)/i.test(n)) ?? others[0] ?? '')
  const [proof, setProof] = useState<Proof>()
  const [busy, running] = useState(false)
  const task = useRef<Worker | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const valid = !!candidate && !!reference && reference !== candidate
  const demo = modules.has('sat_add') && modules.has('sat_ref')
  const replay = useMemo(() => replayInputs(p, proof), [p, proof])
  function dispose() {
    window.clearTimeout(timer.current)
    task.current?.terminate()
    task.current = null
  }
  useEffect(() => {
    setProof(undefined)
    running(false)
    return dispose
  }, [p.files, t, reference, candidate])
  function finish(result: Proof) {
    dispose()
    running(false)
    setProof(result)
  }
  function stop(message: string) {
    finish({ status: 'inconclusive', reference, candidate, inputBits: 0, outputBits: 0, message })
  }
  function run() {
    if (!valid || busy) return
    setProof(undefined)
    running(true)
    try {
      const worker = new Worker(new URL('./formal.worker.ts', import.meta.url), { type: 'module' })
      task.current = worker
      worker.onmessage = ({ data }: MessageEvent<Proof>) => {
        if (task.current === worker) finish(data)
      }
      worker.onerror = worker.onmessageerror = () => {
        if (task.current === worker)
          stop(
            t(
              '无法运行 Yosys，请检查引擎文件后重试。',
              'Yosys could not run. Check the engine files and try again.',
            ),
          )
      }
      timer.current = window.setTimeout(() => {
        if (task.current === worker)
          stop(
            t(
              '45 秒内未得到结论。请缩小设计后重试。',
              'No conclusion in 45 seconds. Try a smaller design.',
            ),
          )
      }, 45000)
      const request: Request = {
        reference,
        candidate,
        sources: inputFiles(p, true),
        zh: t('zh', 'en') === 'zh',
      }
      worker.postMessage(request)
    } catch (e) {
      stop(String(e))
    }
  }
  function selector(side: keyof Pair) {
    const value = side === 'reference' ? reference : candidate
    const label = side === 'reference' ? t('参考模块', 'Reference') : t('待测模块', 'Candidate')
    const def = modules.get(value)
    return (
      <div className="fm-selector">
        <span>{label}</span>
        <div>
          <select
            data-testid={'formal-' + side}
            aria-label={label}
            value={value}
            disabled={busy || names.length < 2}
            onChange={(e) => choose({ candidate, reference, [side]: e.target.value })}
          >
            {!value && <option value="">{t('需要两个模块', 'Need two modules')}</option>}
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <button
            disabled={!def}
            data-testid={'formal-' + side + '-source'}
            title={t('查看源码', 'View source') + ' · ' + value}
            onClick={() => def && go(def.file, def.line)}
          >
            <ArrowUpRight />
          </button>
        </div>
      </div>
    )
  }
  const status = busy ? 'running' : (proof?.status ?? 'idle')
  const label = {
    running: t('正在检查设计并求解…', 'Checking and solving…'),
    idle: t('等待验证', 'Ready'),
    equivalent: t('已证明等价', 'Proved equivalent'),
    different: t('不等价', 'Not equivalent'),
    inconclusive: t('不可判定', 'Inconclusive'),
  }[status]

  return (
    <section className="panel fm-panel">
      <div className="panel-head">
        <h2>
          <Scale />
          {t('组合逻辑等价验证', 'Combinational equivalence')}
        </h2>
        <button data-testid="formal-example" className="outline" onClick={example} disabled={busy}>
          <FlaskConical />
          {t('打开示例', 'Open example')}
        </button>
      </div>
      <div className="fm-body">
        <div className="fm-controls">
          <div className="fm-selectors">
            {selector('reference')}
            {selector('candidate')}
          </div>
          <p>
            {t(
              'Yosys SAT 验证默认参数下两份组合网表对所有 0/1 输入的响应。端口须匹配，不验证延时。寄存器、锁存器、X/Z 连接和不支持的单元会中止验证。',
              'Yosys SAT compares the two untimed netlists for all binary inputs, with matching ports and default parameters. Registers, latches, X/Z connections and unsupported cells stop the proof.',
            )}
          </p>
          <div className="fm-actions">
            {busy ? (
              <button
                className="outline"
                data-testid="formal-cancel"
                onClick={() => stop(t('验证已取消。', 'Proof cancelled.'))}
              >
                <Square />
                {t('取消', 'Cancel')}
              </button>
            ) : (
              <button className="primary" data-testid="formal-run" disabled={!valid} onClick={run}>
                <Scale />
                {t('验证等价性', 'Check equivalence')}
              </button>
            )}
            <small>{t('不依赖波形', 'Independent of simulation')} · 45 s</small>
          </div>
        </div>
        <div className="fm-result">
          <div className="fm-row">
            <strong data-testid="formal-status" data-status={status} aria-live="polite">
              {status === 'equivalent' ? (
                <CheckCircle2 />
              ) : status === 'different' ? (
                <XCircle />
              ) : status === 'inconclusive' ? (
                <CircleAlert />
              ) : (
                <Scale />
              )}
              {label}
            </strong>
            {proof && (
              <button
                onClick={() =>
                  saveFile('equivalence.json', JSON.stringify(proof, null, 2), 'application/json')
                }
              >
                <Download /> JSON
              </button>
            )}
          </div>
          {proof && proof.inputBits > 0 && (
            <div className="fm-range">
              {proof.inputBits} {t('输入位', 'input bits')} · {proof.outputBits}{' '}
              {t('输出位', 'output bits')} · 2<sup>{proof.inputBits}</sup>{' '}
              {t('种输入', 'possible inputs')}
            </div>
          )}
          {proof ? (
            <p className="fm-detail">{proof.message}</p>
          ) : (
            <p>
              {busy
                ? t(
                    '求解器正在寻找让两个模块输出不同的输入。',
                    'The solver is searching for an input that makes the outputs differ.',
                  )
                : names.length < 2
                  ? t(
                      '请添加两个端口相同的组合模块，或打开饱和加法器示例。',
                      'Add two combinational RTL modules with matching ports, or open the saturating adder example.',
                    )
                  : !valid
                    ? t('请选择不同的模块。', 'Choose two different modules.')
                    : demo
                      ? t(
                          '四个仿真采样点都可能通过。试试让 SAT 寻找漏测的输入组合。',
                          'Four trace checks can all pass. Ask SAT to find a missed input.',
                        )
                      : t(
                          '求解器会寻找输出不同的输入组合。若找到反例，可逐位比较两个模块的输出。',
                          'SAT searches for any input that makes the outputs differ. A counterexample shows both output values.',
                        )}
            </p>
          )}
          {proof?.witness && <WitnessView t={t} witness={proof.witness} />}
          {replay && reproduce && (
            <div className="fm-replay">
              <button
                data-testid="formal-replay"
                className="outline"
                onClick={() => reproduce(replay.sw, replay.key)}
              >
                <Play />
                {t('复现反例', 'Replay witness')}
              </button>
              <p>
                {t(
                  '替换 0 ns 的 SW 和 KEY 激励，重新仿真并跳到 10 ns 采样点。',
                  'Replace SW and KEY at 0 ns, rerun simulation and jump to the sample at 10 ns.',
                )}
              </p>
            </div>
          )}
          {demo &&
            proof?.status === 'different' &&
            reference === 'sat_ref' &&
            candidate === 'sat_add' && (
              <details className="fm-help">
                <summary>{t('如何修复示例？', 'How do I fix this example?')}</summary>
                <p>
                  {t(
                    "8 位最多表示 255。打开 sat_add.v，将 sum > 9'd256 改为 sum >= 9'd256，再运行验证。",
                    'Eight bits can hold at most 255. In sat_add.v change > to >= in the clipped assignment, then rerun the proof.',
                  )}
                </p>
              </details>
            )}
        </div>
      </div>
    </section>
  )
}
