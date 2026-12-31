import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  Download,
  FileCode2,
  FileDown,
  Monitor,
  Timer,
  SlidersHorizontal,
  Lightbulb,
  Search,
  X,
  ChevronRight,
} from 'lucide-react'
import { demos, labels, widths, type Demo, type Part, type Mode, type T, type Pin } from './model.ts'
import { type Signal } from './vcd.ts'
import { asset, offline } from './assets.ts'

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onMouseDown={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal">
        <header>
          <h2>{title}</h2>
          <button title="Esc" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Examples({ t, demo, open }: { t: T; demo?: Demo; open: (id: Demo) => void }) {
  const items = demos(t)
  return (
    <div className="examples">
      <p>
        {t(
          '选择示例立即回放，或下载配套测试文件。',
          'Play a trace or download the files to run it locally.',
        )}
      </p>
      {(Object.keys(items) as Demo[]).map((id) => {
        const Icon = { clock: Timer, chaser: Lightbulb, pwm: SlidersHorizontal, raster: Monitor }[id]
        return (
          <div className="example" key={id}>
            <button onClick={() => open(id)}>
              <i>
                <Icon />
              </i>
              <span>
                <b>
                  {items[id][0]}
                  {demo === id && <Check size={15} />}
                </b>
                <small>{items[id][1]}</small>
              </span>
              <ChevronRight />
            </button>
            <a href={asset('examples/' + id + '.v')} download={id + '.v'} title="Verilog">
              <FileCode2 />
              .v
            </a>
            <a href={asset('examples/' + id + '.vcd')} download={id + '.vcd'} title="VCD">
              <FileDown />
              .vcd
            </a>
          </div>
        )
      })}
    </div>
  )
}
export function Guide({ t }: { t: T }) {
  return (
    <div className="guide">
      <h3>{t('01　准备波形', '01　Generate a trace')}</h3>
      <p>
        {t(
          '在 Verilog 测试文件中加入以下代码，把 tb 改为自己的顶层模块名。运行仿真后，将生成的 VCD 拖进页面。',
          'Add the following block to your testbench, replacing tb with the top-level module. Run the simulation and drop the VCD here.',
        )}
      </p>
      <pre>{'initial begin\n  $dumpfile("trace.vcd");\n  $dumpvars(0, tb);\nend'}</pre>
      <a className="text-link" href={asset('examples/clock.v')} download="clock.v">
        <Download size={15} />
        {t('下载数字钟测试文件', 'Download clock testbench')}
      </a>
      <h3>{t('02　连接信号', '02　Map the signals')}</h3>
      <p>
        {t(
          '点击引脚旁的下拉框，搜索完整信号路径并选择信号。可设低电平有效和起始位。LED 和开关从左至右对应 7 至 0 位。按键和拨码开关显示仿真记录，修改输入需重新仿真。',
          'Select any pin to search by path, invert active-low logic and choose a bit offset. LEDs and switches run from bit 7 to bit 0. Switches and buttons show recorded inputs. Re-simulate to change them.',
        )}
      </p>
      <p>
        {t(
          '数码管可选每 4 位一位数字的 BCD 时钟、十六进制、无符号十进制或 7 段原始数据（每位 gfedcba，最低位为 a 段）。横杠表示未知值或数值溢出。',
          'Display packed BCD time, hexadecimal, unsigned decimal or raw segments (gfedcba, bit 0 = a). Dashes indicate unknown values or overflow.',
        )}
      </p>
      <p>
        {t(
          'VGA 模式在像素时钟上升沿读取 RGB，行、场同步低有效。按时间显示所在帧，包含消隐区，可在右侧裁剪。',
          'VGA samples RGB at rising pixel-clock edges with active-low sync. Each complete frame includes porch intervals. Crop it in the side panel.',
        )}
      </p>
      <h3>{t('03　定位与测量', '03　Inspect timing')}</h3>
      {[
        [t('播放或暂停', 'Play or pause'), 'Space'],
        [t('逐时间点移动', 'Step timestamps'), '← / →'],
        [t('跳至起点或终点', 'First or last tick'), 'Home / End'],
        [t('放大波形', 'Zoom in'), t('双击', 'Double click')],
        [t('设置测量起点', 'Measurement anchor'), t('Shift + 单击', 'Shift + click')],
      ].map(([a, b]) => (
        <div className="shortcut" key={a}>
          {a}
          <kbd>{b}</kbd>
        </div>
      ))}
      <p>
        {t(
          '点击绿色时间可输入目标值。1× 代表约 16 秒回放整段记录，与仿真时间无关。最多同时对比 32 路信号。',
          'Click the green time to jump to a value. 1× plays the entire trace in about 16 seconds, independent of simulated time. Compare up to 32 signals.',
        )}
      </p>
      <p>
        {t(
          '在本机解析 VCD，文件上限 32 MiB，最多 10,000 路信号、100 万次变化。超限时请减少导出信号或缩短仿真时间。',
          'Local parsing only. Up to 32 MiB, 10,000 digital signals and one million changes. Export fewer signals or a shorter duration if necessary.',
        )}
      </p>
      {!offline && import.meta.env.PROD && (
        <a className="text-link" href="./WaveBoard.html" download>
          <Download size={15} />
          {t('下载单文件离线版', 'Download offline edition')}
        </a>
      )}
    </div>
  )
}
type PickerProps = {
  t: T
  signals: Signal[]
  selected: string[]
  toggle: (s: Signal) => void
  disabled?: (s: Signal) => boolean
}
export function Picker({ t, signals, selected, toggle, disabled }: PickerProps) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(100)
  const matches = signals.filter((s) => s.path.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <>
      <label className="search">
        <Search />
        <input
          autoFocus
          placeholder={t('搜索信号或模块路径', 'Search by signal or module path')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(100)
          }}
        />
      </label>
      <div className="results">
        {matches.slice(0, limit).map((s) => (
          <button
            key={s.id}
            onClick={() => toggle(s)}
            aria-pressed={selected.includes(s.id)}
            disabled={disabled?.(s)}
          >
            <span className="check">{selected.includes(s.id) && <Check size={14} />}</span>
            <code>{s.path}</code>
            <small>{s.width} bit</small>
          </button>
        ))}
        {!matches.length && <p>{t('没有匹配的信号', 'No matching signals')}</p>}
        {limit < matches.length && (
          <button onClick={() => setLimit(limit + 100)}>
            {t('加载更多', 'Load more')} ({matches.length - limit})
          </button>
        )}
      </div>
    </>
  )
}
export function PinEditor({
  t,
  signals,
  part,
  initial,
  mode,
  apply,
}: {
  t: T
  signals: Signal[]
  part: Part
  initial: Pin
  mode: Mode
  apply: (pin: Pin, mode: Mode) => void
}) {
  const [pin, setPin] = useState(initial)
  const [current, setCurrent] = useState(mode)
  const source = signals.find((s) => s.id === pin.id)
  const max = (source?.width ?? 1) - 1
  const width = part === 'digits' && current === 'seg' ? 42 : widths[part]
  return (
    <>
      <Picker
        t={t}
        signals={signals}
        selected={[pin.id]}
        toggle={(s) => setPin({ ...pin, id: s.id, offset: 0 })}
      />
      <div className="settings">
        <p>
          {labels(t)[part]}　←　
          <code>
            {source
              ? source.name + ' [' + Math.min(max, pin.offset + width - 1) + ':' + pin.offset + ']'
              : t('未连接', 'Unmapped')}
          </code>
        </p>
        {part === 'digits' && (
          <label>
            {t('显示格式', 'Display format')}
            <select value={current} onChange={(e) => setCurrent(e.target.value as Mode)}>
              <option value="time">{t('时钟 · BCD', 'Clock · BCD')}</option>
              <option value="hex">HEX</option>
              <option value="dec">DEC</option>
              <option value="seg">{t('原始段码', 'Raw segments')} · gfedcba</option>
            </select>
          </label>
        )}
        <label>
          {t('起始位', 'Bit offset')}
          <input
            type="number"
            min={0}
            max={max}
            value={pin.offset}
            onChange={(e) =>
              setPin({ ...pin, offset: Math.min(max, Math.max(0, Math.floor(+e.target.value))) })
            }
          />
        </label>
        <label>
          {t('低电平有效', 'Active low')}
          <input
            type="checkbox"
            checked={pin.invert}
            onChange={(e) => setPin({ ...pin, invert: e.target.checked })}
          />
        </label>
      </div>
      <footer>
        <button onClick={() => apply({ id: '', invert: false, offset: 0 }, current)}>
          {t('断开映射', 'Disconnect')}
        </button>
        <button className="primary" onClick={() => apply(pin, current)}>
          {t('应用映射', 'Apply')}
        </button>
      </footer>
    </>
  )
}
