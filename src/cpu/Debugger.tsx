import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftToLine,
  ArrowRightToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode2,
  History,
  Play,
  RotateCcw,
  ScanLine,
} from 'lucide-react'
import { scaleInfo, type T } from '../model.ts'
import { saveFile, type Project } from '../studio/project.ts'
import type { Trace } from '../vcd.ts'
import { assemble, hex, instruction, maxSource, readROM } from './assembler.ts'
import { execution } from './cycles.ts'
import './debugger.css'

type Props = {
  p: Project
  trace?: Trace
  stale: boolean
  t: T
  time: number
  onSeek: (time: number) => void
  apply: (text: string) => void
  close: () => void
}

const byteText = (n: number) => (Number.isFinite(n) ? hex(n) : 'XX')
const operation = (n: number) => (Number.isFinite(n) ? instruction(n) : '—')

export default function Debugger({ p, trace, stale, t, time, onSeek, apply, close }: Props) {
  const initial = useMemo(
    () => readROM(p.files.find((f) => f.name === 'program.hex')?.text ?? '', t),
    [p.files, t],
  )
  const original = initial.ok ? initial.source : ''
  const [source, setSource] = useState(original)
  const [selection, setLine] = useState<number>()
  const [cursor, setCursor] = useState(time)
  const [decimal, setDecimal] = useState(false)
  const editor = useRef<HTMLTextAreaElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const rows = useRef<HTMLDivElement>(null)
  const program = useMemo(() => assemble(source, t), [source, t])
  const history = useMemo(() => trace && execution(trace, p.bench), [trace, p.bench])
  const cycles = history?.cycles ?? []
  const after = cycles.findIndex((c) => c.time > cursor)
  const index = after < 0 ? cycles.length - 1 : Math.max(0, after - 1)
  const current = cycles[index]
  const same = program.ok && initial.ok && program.bytes.every((b, i) => b === initial.bytes[i])
  const dirty = source !== original
  const highlight = !stale && same && current && program.bytes[current.pc] === current.instruction
  const line = selection ?? (highlight && program.ok ? program.lines[current.pc] : 1)
  const changed = !same && dirty
  const format = scaleInfo(trace?.timescale ?? '1ns').format
  const register = (n: number) => (!Number.isFinite(n) ? 'XX' : decimal ? String(n) : hex(n))
  useEffect(() => setCursor(time), [time])
  useEffect(() => {
    const scroller = rows.current
    const row = scroller?.querySelector<HTMLButtonElement>('[aria-current=true]')
    if (!row || !scroller) return
    if (
      row.offsetTop < scroller.scrollTop ||
      row.offsetTop + row.offsetHeight > scroller.scrollTop + scroller.clientHeight
    )
      scroller.scrollTop = row.offsetTop - (scroller.clientHeight - row.offsetHeight) / 2
  }, [index])

  function select(target: number, focus = true) {
    const el = editor.current
    if (!el || !target) return
    const lines = source.split('\n')
    const from = lines.slice(0, target - 1).reduce((a, b) => a + b.length + 1, 0)
    if (focus) el.focus({ preventScroll: true })
    el.setSelectionRange(from, from + (lines[target - 1]?.length ?? 0))
    const y = 22 * (target - 1)
    if (y < el.scrollTop || y + 42 > el.scrollTop + el.clientHeight)
      el.scrollTop = y - el.clientHeight / 2 + 20
    setLine(target)
  }

  function seek(i: number) {
    const cycle = cycles[i]
    if (!cycle) return
    setCursor(cycle.time)
    onSeek(cycle.time)
    if (!stale && same && program.bytes[cycle.pc] === cycle.instruction)
      select(program.lines[cycle.pc], false)
  }

  function write() {
    if (program.ok) apply(program.rom)
    else select(program.line)
  }

  const controls = [
    [ArrowLeftToLine, t('首条指令', 'First instruction'), 0],
    [ChevronLeft, t('上一条指令', 'Previous instruction'), index - 1],
    [ChevronRight, t('下一条指令', 'Next instruction'), index + 1],
    [ArrowRightToLine, t('末条指令', 'Last instruction'), cycles.length - 1],
  ] as const

  return (
    <div className="cpu-debugger">
      <div className="cpu-columns">
        <section>
          <div className="cpu-toolbar">
            <FileCode2 />
            <strong>program.asm</strong>
            <button
              title={t('还原本次编辑', 'Revert edits')}
              aria-label={t('还原本次编辑', 'Revert edits')}
              disabled={!dirty}
              onClick={() => {
                setSource(original)
                setLine(undefined)
                if (editor.current) editor.current.scrollTop = 0
              }}
            >
              <RotateCcw />
            </button>
            <button
              title={t('下载汇编源码', 'Download assembly')}
              disabled={!source}
              onClick={() => saveFile('program.asm', source, 'text/plain;charset=utf-8')}
            >
              <Download />
              .asm
            </button>
          </div>
          <div className="cpu-editor">
            <div ref={gutter} className="cpu-gutter" aria-hidden="true">
              {source.split('\n').map((_, i) => (
                <div
                  key={i}
                  className={
                    !program.ok && program.line === i + 1 ? 'bad' : line === i + 1 ? 'selected' : ''
                  }
                >
                  {i + 1}
                </div>
              ))}
            </div>
            <textarea
              aria-label={t('汇编源码', 'Assembly source')}
              aria-invalid={!program.ok}
              placeholder={'LDA 1\nOUT\nHALT'}
              value={source}
              ref={editor}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              maxLength={maxSource}
              onScroll={(e) => {
                if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop
              }}
              onSelect={(e) =>
                setLine(source.slice(0, e.currentTarget.selectionStart).split('\n').length)
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault()
                  write()
                }
              }}
              onChange={(e) => setSource(e.currentTarget.value)}
            />
          </div>
          <div className="cpu-validation" aria-live="polite">
            {program.ok ? (
              <>
                <Check />
                {t('汇编通过', 'Assembled')} <code>{program.lines.length} / 16 B</code>
              </>
            ) : (
              <button className="bad" onClick={() => select(program.line)}>
                <AlertTriangle />
                {t('第 ', 'Line ')}
                {program.line}
                {t(' 行', '')} · {program.message}
              </button>
            )}
          </div>
          <div className="cpu-rom">
            <div>
              <strong>program.hex</strong>
              <small>{t('点击字节定位源码', 'Click a byte to select its line')}</small>
            </div>
            <div className="cpu-memory">
              {Array.from({ length: 16 }, (_, i) => {
                const n = program.ok ? program.bytes[i] : undefined
                return (
                  <button
                    key={i}
                    className={highlight && current.pc === i ? 'running' : ''}
                    aria-pressed={program.ok && !!line && program.lines[i] === line}
                    title={n === undefined ? '' : hex(i) + ' · ' + instruction(n)}
                    disabled={!program.ok || !program.lines[i]}
                    onClick={() => {
                      if (program.ok) select(program.lines[i])
                    }}
                  >
                    <small>{i.toString(16).toUpperCase()}</small>
                    {n === undefined ? '––' : hex(n)}
                  </button>
                )
              })}
            </div>
          </div>
        </section>
        <section>
          <div className="cpu-toolbar">
            <History />
            <strong>{t('执行记录', 'Execution trace')}</strong>
            {current && (
              <button
                className="cpu-radix"
                onClick={() => setDecimal(!decimal)}
                title={t('切换寄存器进制', 'Toggle register radix')}
              >
                {decimal ? 'DEC' : 'HEX'}
              </button>
            )}
            {controls.map(([Icon, label, to]) => (
              <button
                key={label}
                aria-label={label}
                title={label}
                disabled={!current || to === index || to < 0 || to >= cycles.length}
                onClick={() => seek(to)}
              >
                <Icon />
              </button>
            ))}
          </div>
          {current ? (
            <>
              <div className="cpu-registers">
                {(
                  [
                    ['PC', current.next],
                    ['A', current.a],
                    ['B', current.b],
                    ['LED', current.led],
                  ] as const
                ).map(([name, n]) => (
                  <div key={name}>
                    <small>{name}</small>
                    <b>{register(n)}</b>
                  </div>
                ))}
              </div>
              <div className="cpu-row labels">
                <span>{t('时间', 'Time')}</span>
                <span>PC</span>
                <span>{t('执行指令', 'Instruction')}</span>
                <span>A</span>
                <span>B</span>
                <span>LED</span>
              </div>
              <div
                className="cpu-history"
                ref={rows}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault()
                    const to = index + (e.key === 'ArrowUp' ? -1 : 1)
                    seek(to)
                    rows.current?.querySelectorAll('button')[to]?.focus({ preventScroll: true })
                  }
                }}
              >
                {cycles.map((cycle, i) => (
                  <button
                    key={cycle.time}
                    className="cpu-row"
                    aria-current={i === index}
                    tabIndex={i === index ? 0 : -1}
                    onClick={() => seek(i)}
                  >
                    <span>{format(cycle.time)}</span>
                    <span>{register(cycle.pc)}</span>
                    <span className={cycle.halted ? 'halt' : cycle.instruction >> 4 === 4 ? 'out' : ''}>
                      {operation(cycle.instruction)}
                    </span>
                    <span>{register(cycle.a)}</span>
                    <span>{register(cycle.b)}</span>
                    <span>{register(cycle.led)}</span>
                  </button>
                ))}
              </div>
              <div className="cpu-trace-status">
                <code>
                  {index + 1} / {cycles.length}
                  {history?.truncated ? '+' : ''}
                </code>
                {stale || changed ? (
                  <span className="warn">
                    {t('上次仿真，待重新运行', 'Previous run · rerun to update')}
                  </span>
                ) : (
                  <span>
                    {t('执行后 PC', 'Next PC')} {byteText(current.next)} · {format(current.time)}
                  </span>
                )}
                <button
                  title={t('在波形中查看', 'Show in waveform')}
                  aria-label={t('在波形中查看', 'Show in waveform')}
                  onClick={() => {
                    onSeek(current.time)
                    close()
                  }}
                >
                  <ScanLine />
                </button>
              </div>
            </>
          ) : (
            <div className="cpu-empty">
              <History />
              {t(
                '请运行 Tiny CPU，载入真实的指令记录。',
                'Run Tiny CPU to inspect its recorded instructions.',
              )}
            </div>
          )}
        </section>
      </div>
      {!initial.ok && (
        <div className="cpu-warning">
          {t('无法载入原 ROM', 'Could not load original ROM')} · {initial.message}{' '}
          {t('写入将替换原文件。', 'Applying will replace it.')}
        </div>
      )}
      <details>
        <summary>{t('指令集与标签', 'Instruction set & labels')}</summary>
        <div className="cpu-help">
          <code>LDA n · LDB n</code>
          {t(
            '向寄存器写入 0–15，支持十进制、0x 和 0b。',
            'Load A or B with 0–15 in decimal, 0x hex or 0b binary.',
          )}
          <code>ADD B · DEC B</code>
          {t(
            'A ← A + B，B ← B − 1，保留低 8 位。',
            'A ← A + B or B ← B − 1. Results wrap to eight bits.',
          )}
          <code>JNZ label</code>
          {t(
            'B 非零时跳到标签或地址。例如 loop: ADD B。',
            'Jump to a label or address if B is nonzero. Example: loop: ADD B.',
          )}
          <code>OUT · HALT · NOP</code>
          {t('将 A 送到 LED、停机或空操作。', 'Send A to LEDs, halt or skip a cycle.')}
          <code>.byte 0xFF</code>
          {t(
            '按原值写入一个字节。分号或 // 后为注释。',
            'Write one raw byte. Use ; or // for comments.',
          )}
        </div>
      </details>
      <footer>
        <small>
          {t(
            '写入将更新 ROM 并重新仿真。验证项仍以原程序为准。',
            'Applying updates the ROM and reruns simulation. Checks still target the starter program.',
          )}
        </small>
        <button className="outline" onClick={close}>
          {t('取消', 'Cancel')}
        </button>
        <button className="primary" disabled={!program.ok} onClick={write}>
          <Play />
          {t('写入并运行', 'Apply & run')}
        </button>
      </footer>
    </div>
  )
}
