import { useEffect, useMemo, useState } from 'react'
import {
  Cable,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  LocateFixed,
  Radio,
  RotateCcw,
  Search,
  Settings2,
  TriangleAlert,
  WandSparkles,
} from 'lucide-react'
import { Dialog } from '../Dialogs.tsx'
import { ScopePicker } from '../analysis/ScopePicker.tsx'
import { frequency } from '../analysis/timing.ts'
import { scaleInfo, type T } from '../model.ts'
import type { Trace } from '../vcd.ts'
import {
  csv,
  decodeUart,
  decodeSpi,
  decodeI2c,
  estimateBitTicks,
  hex,
  MAX_ROWS,
  type Decoded,
  type Issue,
  type Packet,
  type Protocol,
  type SpiConfig,
  type UartConfig,
} from './decode.ts'
import { busPins, detectPins, type Pin, type PinMap } from './signals.ts'
import './protocols.css'

type Props = { trace: Trace; t: T; onSeek: (time: number) => void }
const labels: Record<Pin, string> = {
  line: 'TX / RX',
  clock: 'SCLK',
  mosi: 'MOSI',
  miso: 'MISO',
  cs: 'CS',
  scl: 'SCL',
  sda: 'SDA',
}
const modes: Protocol[] = ['UART', 'SPI', 'I²C']
const pageSize = 50
const defaultSpi: SpiConfig = { mode: 0, lsbFirst: false, width: 8, activeHigh: false }
const defaultUart: UartConfig = { bitTicks: 0, dataBits: 8, parity: 'none', stopBits: 1 }

function settingsFor(trace: Trace) {
  const { pins, protocol } = detectPins(trace.signals)
  return {
    trace,
    pins,
    protocol,
    spi: defaultSpi,
    pullUp: false,
    uart: {
      ...defaultUart,
      bitTicks: pins.line ? (estimateBitTicks(pins.line) ?? 0) : 0,
    },
  }
}

// Following a packet opens the waveform tab and unmounts this panel. Keep
// manual pin and timing choices only as long as the capture itself is retained.
const byTrace = new WeakMap<Trace, ReturnType<typeof settingsFor>>()

function exportCsv(protocol: Protocol, scale: string, rows: Packet[]) {
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', csv(protocol, scale, rows)], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.download = 'waveboard-' + protocol.toLowerCase().replace('²', '2') + '.csv'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function fields(row: Packet, protocol: Protocol) {
  if (protocol === 'I²C') return [row.kind, hex(row.value), row.direction, row.ack]
  if (protocol === 'SPI')
    return [hex(row.value), hex(row.reply), String((row.value || row.reply)?.length ?? 0)]
  const n = row.value && /^[01]+$/.test(row.value) ? parseInt(row.value, 2) : undefined
  return [
    hex(row.value),
    n?.toString(),
    n !== undefined && n >= 32 && n <= 126 ? (n === 32 ? '␣' : String.fromCharCode(n)) : undefined,
  ]
}

function PacketTable({
  t,
  trace,
  onSeek,
  protocol,
  result,
}: Props & { protocol: Protocol; result: Decoded }) {
  const { format } = scaleInfo(trace.timescale)
  const [page, setPage] = useState(0)
  const [query, setQuery] = useState('')
  const [errorsOnly, setErrorsOnly] = useState(false)
  const errors = useMemo(() => result.rows.filter((r) => r.issues.length).length, [result])
  const issues: Record<Issue, string> = {
    start: t('起始位错误', 'False start'),
    parity: t('校验错误', 'Parity error'),
    stop: t('停止位错误', 'Framing error'),
    unknown: t('未知位', 'Unknown bits'),
    partial: t('数据不完整', 'Incomplete'),
    missingStop: t('缺少 STOP', 'Missing STOP'),
    address10: t('10 位寻址未解析', '10-bit prefix'),
  }
  const rows = useMemo(() => {
    const filter = query.trim().toLowerCase()
    return result.rows.filter(
      (row) =>
        (!errorsOnly || row.issues.length) &&
        (!filter || fields(row, protocol).some((field) => field?.toLowerCase().includes(filter))),
    )
  }, [result, query, errorsOnly, protocol])
  const last = Math.max(0, Math.ceil(rows.length / pageSize) - 1)
  const current = Math.min(page, last)
  const offset = current * pageSize
  const columns =
    protocol === 'UART'
      ? ['HEX', 'DEC', 'ASCII']
      : protocol === 'SPI'
        ? ['MOSI', 'MISO', t('位数', 'Bits')]
        : [t('类型', 'Type'), 'HEX', 'R/W', 'ACK']
  return (
    <div className="wb-decoded">
      <div className="wb-proto-summary">
        <strong>
          {result.rows.length.toLocaleString()} {t('条记录', 'records')}
        </strong>
        <button
          aria-pressed={errorsOnly}
          className="wb-error-filter"
          title={t('只看异常', 'Show errors only')}
          onClick={() => {
            setErrorsOnly(!errorsOnly)
            setPage(0)
          }}
        >
          <TriangleAlert />
          {errors} {t('异常', 'issues')}
        </button>
        <label className="wb-proto-search">
          <Search />
          <input
            aria-label={t('搜索解码结果', 'Search decoded data')}
            placeholder={t('筛选数据', 'Filter data')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
          />
        </label>
        <button
          className="outline"
          disabled={!rows.length}
          title={t('导出筛选结果', 'Export filtered rows')}
          onClick={() => exportCsv(protocol, trace.timescale, rows)}
        >
          <Download />
          CSV
        </button>
      </div>
      {result.limited && (
        <p className="wb-proto-limit">
          {t('记录超过上限，仅显示前', 'Result truncated to')} {MAX_ROWS.toLocaleString()}{' '}
          {t('条。', 'records.')}
        </p>
      )}
      <div className="wb-packet-scroll" key={current}>
        <table className="wb-packets">
          <thead>
            <tr>
              <th>#</th>
              <th>{t('起始时间', 'Start')}</th>
              <th>{t('结束时间', 'End')}</th>
              {columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
              <th>{t('状态', 'Status')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(offset, offset + pageSize).map((row, i) => {
              const seekLabel = t('定位到波形', 'Go to waveform') + ' · ' + format(row.start)
              return (
                <tr key={i} onClick={() => onSeek(row.start)} title={seekLabel}>
                  <td>{offset + i + 1}</td>
                  <td>
                    <button aria-label={seekLabel}>
                      <LocateFixed />
                      {format(row.start)}
                    </button>
                  </td>
                  <td>{format(row.end)}</td>
                  {fields(row, protocol).map((v, j) => (
                    <td key={j} className={v === 'NACK' ? 'wb-proto-nack' : undefined}>
                      {v || '—'}
                    </td>
                  ))}
                  <td>
                    <span className={'wb-proto-status' + (row.issues.length ? ' bad' : '')}>
                      {row.issues.map((issue) => issues[issue]).join(' · ') ||
                        (row.ack === 'NACK' ? t('已解码', 'Decoded') : 'OK')}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length && (
          <div className="wb-proto-empty">
            <Search />
            <p>
              {result.rows.length
                ? t('没有匹配的记录', 'No matching records')
                : t(
                    '未找到有效传输。请检查引脚、采样设置和仿真窗口。',
                    'No transfers found. Check pins, sampling settings and capture window.',
                  )}
            </p>
          </div>
        )}
      </div>
      <div className="wb-proto-pages">
        <span>{t('点击记录，跳转到对应波形', 'Select a record to inspect the waveform')}</span>
        <button
          disabled={!current}
          aria-label={t('上一页', 'Previous page')}
          onClick={() => setPage(current - 1)}
        >
          <ChevronLeft />
        </button>
        <code>
          {current + 1} / {last + 1}
        </code>
        <button
          disabled={current === last}
          aria-label={t('下一页', 'Next page')}
          onClick={() => setPage(current + 1)}
        >
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}

export default function Protocols(props: Props) {
  const { trace, t } = props
  const signals = useMemo(() => trace.signals.filter((s) => s.width === 1), [trace])
  const [settings, setSettings] = useState(() => byTrace.get(trace) ?? settingsFor(trace))
  const [edit, setEdit] = useState<Pin>()
  useEffect(() => {
    byTrace.set(settings.trace, settings)
  }, [settings])
  if (settings.trace !== trace) {
    setSettings(byTrace.get(trace) ?? settingsFor(trace))
    setEdit(undefined)
  }
  const { protocol, pins, uart, spi, pullUp } = settings
  const setUart = (change: Partial<UartConfig>) =>
    setSettings({ ...settings, uart: { ...uart, ...change } })
  const setSpi = (change: Partial<SpiConfig>) => setSettings({ ...settings, spi: { ...spi, ...change } })
  const pick = (field: Pin, signal?: PinMap[Pin]) => {
    const bitTicks = field === 'line' && signal ? (estimateBitTicks(signal) ?? 0) : 0
    setSettings({
      ...settings,
      pins: { ...pins, [field]: signal },
      uart: field === 'line' ? { ...uart, bitTicks } : uart,
    })
    setEdit(undefined)
  }
  const estimate = useMemo(() => pins.line && estimateBitTicks(pins.line), [pins.line])
  const validTicks = Number.isSafeInteger(uart.bitTicks) && uart.bitTicks >= 1
  const decoded = useMemo(() => {
    if (protocol === 'UART' && pins.line && validTicks) return decodeUart(pins.line, trace.end, uart)
    if (protocol === 'SPI' && pins.clock && (pins.mosi || pins.miso))
      return decodeSpi({ ...pins, clock: pins.clock }, trace.end, spi)
    if (protocol === 'I²C' && pins.scl && pins.sda)
      return decodeI2c(pins.scl, pins.sda, trace.end, pullUp)
  }, [trace, protocol, pins, uart, spi, pullUp, validTicks])
  const notes: Record<Protocol, string> = {
    UART: t(
      '空闲高电平，低位先发。按最短脉宽估算位周期，连续相同位会使估计偏大，请核对。',
      'Idle high, LSB first. The shortest pulse is an estimate and may span multiple bits. Check the period.',
    ),
    SPI: t(
      '至少连接一路数据。未连接 CS 时连续采样，片选释放时结束当前字。',
      'Connect at least one data line. Without CS, sampling is continuous. Releasing CS ends a word.',
    ),
    'I²C': t(
      '按 SCL 上升沿采样，解析 7 位地址、方向、应答与重复起始。NACK 单独显示。',
      'Sample on SCL rising edges. Decode 7-bit addresses, direction, ACK and repeated START. NACK is shown separately.',
    ),
  }
  return (
    <section className="wb-protocol" aria-label={t('协议分析', 'Protocol analyzer')}>
      <div className="wb-proto-top">
        <h2>
          <Radio />
          {t('协议分析', 'Protocol analyzer')}
        </h2>
        <div className="wb-proto-switch">
          {modes.map((mode) => (
            <button
              key={mode}
              aria-pressed={protocol === mode}
              onClick={() => setSettings({ ...settings, protocol: mode })}
            >
              {mode}
            </button>
          ))}
        </div>
        <code>
          {t('时间精度', 'Timescale')} {trace.timescale}
        </code>
      </div>
      <div className="wb-proto-grid">
        <div className="wb-proto-settings">
          <div className="wb-proto-config-title">
            <Settings2 />
            {t('解码设置', 'Decoder settings')}
            <button
              aria-label={t('重置解码设置', 'Reset decoder settings')}
              onClick={() => setSettings({ ...settingsFor(trace), protocol })}
            >
              <RotateCcw />
            </button>
          </div>
          {busPins[protocol].map((pin) => (
            <div className="wb-proto-pin" key={pin}>
              <span>{labels[pin]}</span>
              <button
                title={pins[pin]?.path}
                aria-label={labels[pin] + t(' 信号', ' pin')}
                onClick={() => setEdit(pin)}
              >
                <code>
                  {pins[pin]?.path ||
                    (pin === 'cs' ? t('连续采样', 'Continuous') : t('选择信号', 'Choose pin'))}
                </code>
                <ChevronDown />
              </button>
            </div>
          ))}
          <hr />
          {protocol === 'UART' && (
            <>
              <label>
                {t('位周期', 'Bit period')} (ticks)
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={uart.bitTicks || ''}
                  aria-invalid={!validTicks}
                  onChange={(e) => setUart({ bitTicks: +e.target.value })}
                />
              </label>
              <div className="wb-proto-estimate">
                <button disabled={!estimate} onClick={() => estimate && setUart({ bitTicks: estimate })}>
                  <WandSparkles />
                  {t('估算', 'Estimate')}
                </button>
                {validTicks && (
                  <code>{frequency(uart.bitTicks, trace.timescale).replace('Hz', 'Bd')}</code>
                )}
              </div>
              <label>
                {t('数据位', 'Data bits')}
                <select value={uart.dataBits} onChange={(e) => setUart({ dataBits: +e.target.value })}>
                  {[5, 6, 7, 8, 9].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                {t('校验位', 'Parity')}
                <select
                  value={uart.parity}
                  onChange={(e) => setUart({ parity: e.target.value as UartConfig['parity'] })}
                >
                  <option value="none">{t('无', 'None')}</option>
                  <option value="even">{t('偶校验', 'Even')}</option>
                  <option value="odd">{t('奇校验', 'Odd')}</option>
                </select>
              </label>
              <label>
                {t('停止位', 'Stop bits')}
                <select
                  value={uart.stopBits}
                  onChange={(e) => setUart({ stopBits: +e.target.value as 1 | 2 })}
                >
                  <option>1</option>
                  <option>2</option>
                </select>
              </label>
            </>
          )}
          {protocol === 'SPI' && (
            <>
              <label>
                {t('模式', 'Mode')}
                <select value={spi.mode} onChange={(e) => setSpi({ mode: +e.target.value })}>
                  {[0, 1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n} · {n === 0 || n === 3 ? t('上升沿', 'Rising') : t('下降沿', 'Falling')}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('字长', 'Word bits')}
                <select value={spi.width} onChange={(e) => setSpi({ width: +e.target.value })}>
                  {Array.from({ length: 32 }, (_, i) => (
                    <option key={i}>{i + 1}</option>
                  ))}
                </select>
              </label>
              <label>
                {t('位序', 'First bit')}
                <select
                  value={Number(spi.lsbFirst)}
                  onChange={(e) => setSpi({ lsbFirst: !!+e.target.value })}
                >
                  <option value={0}>MSB</option>
                  <option value={1}>LSB</option>
                </select>
              </label>
              <label>
                {t('片选有效', 'CS active')}
                <select
                  disabled={!pins.cs}
                  value={Number(spi.activeHigh)}
                  onChange={(e) => setSpi({ activeHigh: !!+e.target.value })}
                >
                  <option value={0}>{t('低电平', 'Low')}</option>
                  <option value={1}>{t('高电平', 'High')}</option>
                </select>
              </label>
            </>
          )}
          {protocol === 'I²C' && (
            <label>
              {t('模拟上拉 · Z 视作 1', 'Pull-up · read Z as 1')}
              <input
                type="checkbox"
                checked={pullUp}
                onChange={(e) => setSettings({ ...settings, pullUp: e.target.checked })}
              />
            </label>
          )}
          <p>{notes[protocol]}</p>
        </div>
        {decoded ? (
          <PacketTable {...props} key={protocol} protocol={protocol} result={decoded} />
        ) : (
          <div className="wb-proto-empty">
            <Cable />
            <p>
              {protocol === 'UART' && pins.line
                ? t('请输入每一位占用的仿真时间点数。', 'Enter the number of simulation ticks per bit.')
                : t('选择单比特信号，即可在本地解码。', 'Select one-bit signals to decode locally.')}
            </p>
          </div>
        )}
      </div>
      {edit && (
        <Dialog
          title={labels[edit] + ' · ' + t('选择信号', 'Choose signal')}
          close={() => setEdit(undefined)}
        >
          <ScopePicker
            t={t}
            signals={signals}
            selected={[pins[edit]?.id ?? '']}
            toggle={(s) => pick(edit, s)}
          />
          <footer>
            <button onClick={() => pick(edit)}>{t('断开映射', 'Disconnect')}</button>
          </footer>
        </Dialog>
      )}
    </section>
  )
}
