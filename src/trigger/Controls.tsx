import { useState, type ReactNode } from 'react'
import {
  Bookmark,
  BookmarkPlus,
  Check,
  ChevronDown,
  Filter,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import type { T } from '../model.ts'
import { bitRange, type Signal, type Trace } from '../vcd.ts'
import {
  blockedChange,
  limits,
  operations,
  signature,
  starter,
  term,
  type Op,
  type Term,
  type TriggerConfig,
} from './engine.ts'
import { fits, maxPresets, readPresets, storePresets, type Preset } from './presets.ts'

type Props = {
  trace: Trace
  t: T
  projectId: string
  config: TriggerConfig
  valid: boolean
  reset: () => void
  update: (q: TriggerConfig) => void
}

function SignalPicker({
  items,
  id,
  label,
  selected,
  set,
  blank,
  t,
}: {
  items: Signal[]
  id: string
  label: string
  selected: string
  set: (s: string) => void
  blank?: string
  t: T
}) {
  const [searching, search] = useState(false)
  const [query, filter] = useState('')
  const current = items.find((s) => s.id === selected)
  const name = (s: Signal) => s.path + bitRange(s)
  const many = items.length > 128
  const queryPart = query.trim().toLowerCase()
  const options = many
    ? items.filter((s) => !queryPart || s.path.toLowerCase().includes(queryPart)).slice(0, 128)
    : items
  return (
    <div className="tg-signal">
      {searching && many && (
        <input
          type="search"
          autoFocus
          aria-label={t('筛选通道', 'Filter channels')}
          value={query}
          maxLength={128}
          placeholder={t('最多显示前 128 项', 'First 128 results')}
          onChange={(e) => filter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              search(false)
              filter('')
            }
          }}
        />
      )}
      <div>
        <select
          data-testid={id}
          title={current ? name(current) : label}
          value={selected}
          aria-label={label}
          onChange={(e) => {
            set(e.target.value)
            filter('')
            search(false)
          }}
        >
          {blank && <option value="">{blank}</option>}
          {current && !options.includes(current) && <option value={current.id}>{name(current)}</option>}
          {!current && selected && (
            <option value={selected} disabled>
              {selected}
            </option>
          )}
          {options.map((s) => (
            <option key={s.id} value={s.id}>
              {name(s)}
            </option>
          ))}
          {!options.length && <option disabled>{t('无匹配', 'No match')}</option>}
        </select>
        {many && (
          <button
            type="button"
            className="tg-icon"
            onClick={() => {
              search(!searching)
              filter('')
            }}
            aria-pressed={searching}
            title={t('筛选信号，最多显示前 128 项', 'Filter signals. First 128 shown.')}
          >
            <Search />
          </button>
        )}
      </div>
    </div>
  )
}

function Amount({
  label,
  lead,
  trail,
  value,
  set,
  field,
  min = 1,
}: {
  label: string
  lead?: string
  trail?: string
  value: number
  set: (n: number) => void
  field: string
  min?: number
}) {
  return (
    <label className="tg-number">
      {lead}
      <input
        type="number"
        data-testid={'trigger-' + field}
        aria-label={label}
        inputMode="numeric"
        min={min}
        max={limits.cycles}
        value={Number.isNaN(value) ? '' : value}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
      {trail}
    </label>
  )
}
function Terms({
  id,
  terms,
  set,
  t,
  trace,
}: {
  id: 'a' | 'b'
  terms: Term[]
  set: (terms: Term[]) => void
  t: T
  trace: Trace
}) {
  const labels: Record<Op, string> = {
    eq: t('相等', 'Equal'),
    ne: t('不等', 'Different'),
    rise: t('上升', 'Rise'),
    fall: t('下降', 'Fall'),
    change: t('变化', 'Change'),
    unknown: t('含 X/Z', 'Has X/Z'),
  }
  const symbol: Record<Op, string> = {
    eq: '=',
    ne: '≠',
    rise: '↑',
    fall: '↓',
    change: 'Δ',
    unknown: 'X/Z',
  }
  return (
    <>
      {terms.map((row, i) => {
        const current = trace.signals.find((s) => s.id === row.signal)
        const update = (patch: Partial<Term>) =>
          set(terms.map((term, k) => (i === k ? { ...term, ...patch } : term)))
        const literal = row.op === 'eq' || row.op === 'ne'
        const key = 'trigger-' + id + '-' + i
        const position = ' · ' + id.toUpperCase() + (i + 1)
        return (
          <div key={key} className="tg-term">
            <SignalPicker
              items={trace.signals}
              id={key + '-signal'}
              label={t('信号', 'Signal') + position}
              selected={row.signal}
              set={(signal) => {
                const wide = trace.signals.find((s) => s.id === signal)?.width !== 1
                update({
                  signal,
                  ...(wide && (row.op === 'rise' || row.op === 'fall') ? { op: 'change' } : {}),
                })
              }}
              t={t}
            />
            <select
              value={row.op}
              aria-label={t('条件', 'Condition') + position}
              title={labels[row.op]}
              data-testid={key + '-op'}
              onChange={(e) => update({ op: e.target.value as Op })}
            >
              {operations.map((op) => (
                <option
                  key={op}
                  value={op}
                  disabled={current?.width !== 1 && (op === 'rise' || op === 'fall')}
                >
                  {symbol[op]}　{labels[op]}
                </option>
              ))}
            </select>
            {literal ? (
              <input
                className="tg-match"
                aria-label={t('目标值', 'Target') + position}
                data-testid={key + '-value'}
                type="text"
                autoCapitalize="off"
                autoComplete="off"
                maxLength={limits.literal}
                spellCheck={false}
                value={row.value}
                onChange={(e) => update({ value: e.target.value })}
              />
            ) : (
              <span>{labels[row.op]}</span>
            )}
            {terms.length > 1 ? (
              <button
                type="button"
                className="tg-icon"
                aria-label={t('移除条件', 'Remove') + position}
                onClick={() => set(terms.filter((_, k) => i !== k))}
              >
                <X />
              </button>
            ) : (
              <span />
            )}
          </div>
        )
      })}
      {terms.length < limits.terms && (
        <button
          className="tg-add"
          data-testid={'trigger-add-' + id}
          type="button"
          onClick={() => {
            const candidate = trace.signals.find(
              (s) => !terms.some((v) => v.signal === s.id) && s.width === 1 && s.id !== terms[0].signal,
            )
            set([...terms, term(candidate?.id ?? terms[0].signal)])
          }}
        >
          <Plus />
          {t('同时满足', 'Add AND')}
        </button>
      )}
    </>
  )
}

function Presets({ t, trace, projectId, config, update, valid }: Props) {
  const [items, list] = useState(() => readPresets(projectId))
  const [title, name] = useState('')
  const [deleting, remove] = useState<string>()
  const [status, show] = useState<ReturnType<typeof storePresets>>()
  const [open, toggle] = useState(false)
  function save(next: Preset[]) {
    const result = storePresets(projectId, items, next)
    show(result)
    if (result === 'ok') {
      list(next)
      name('')
    } else if (result === 'conflict') list(readPresets(projectId))
    remove(undefined)
  }
  const builtIn = open ? blockedChange(trace) : undefined
  const duplicate = items.some((item) => item.title === title.trim())
  const canSave = !!title.trim() && valid && !duplicate && items.length < maxPresets
  const messages = {
    storage: t('浏览器存储不可用。', 'Storage unavailable.'),
    full: t('存储已满，请移除部分预设。', 'Out of storage. Remove a preset.'),
    conflict: t('另一窗口更新了预设，已重新读取。', 'Reloaded presets changed in another tab.'),
    ok: t('已更新本机预设。', 'Local presets updated.'),
  }
  return (
    <>
      <button
        data-testid="trigger-presets"
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (!open) list(readPresets(projectId))
          toggle(!open)
          show(undefined)
          remove(undefined)
        }}
      >
        <Bookmark />
        {t('预设', 'Presets')} {items.length || ''}
      </button>
      {open && (
        <div className="tg-library">
          {builtIn && (
            <div className="tg-builtins">
              <div className="tg-caption">{t('数据流预设', 'Stream presets')}</div>
              <button
                type="button"
                className="tg-preset"
                onClick={() => {
                  update(starter(trace))
                  toggle(false)
                }}
              >
                {t('反压后恢复握手', 'Transfer after stall')}
              </button>
              <button
                type="button"
                className="tg-preset"
                data-testid="trigger-blocked-change"
                onClick={() => {
                  update(builtIn)
                  toggle(false)
                }}
              >
                {t('反压后下一拍数据变化', 'Data changed one cycle after stall')}
              </button>
            </div>
          )}
          <div className="tg-caption">
            {t('本工程 · 仅在本机保存', 'This project · local only')}{' '}
            <span>
              {items.length} / {maxPresets}
            </span>
          </div>
          <div className="tg-flex">
            <input
              aria-label={t('预设名称', 'Preset name')}
              placeholder={t('给当前条件命名', 'Name your trigger')}
              data-testid="trigger-name"
              value={title}
              maxLength={48}
              onChange={(e) => {
                name(e.target.value)
                show(undefined)
              }}
            />
            <button
              type="button"
              data-testid="trigger-save"
              className="tg-action"
              disabled={!canSave}
              onClick={() =>
                save([
                  { title: title.trim(), settings: config, shape: signature(trace, config) },
                  ...items,
                ])
              }
            >
              <BookmarkPlus />
              {t('保存', 'Save')}
            </button>
          </div>
          {(duplicate || status) && (
            <p role="status">
              {duplicate ? t('名称已占用。', 'Name already used.') : status && messages[status]}
            </p>
          )}
          {items.map((item) => {
            const compatible = fits(trace, item)
            const current = deleting === item.title
            return (
              <div key={item.title} className="tg-flex">
                <button
                  type="button"
                  title={item.title}
                  data-testid="trigger-load"
                  className="tg-preset"
                  disabled={!compatible || current}
                  onClick={() => {
                    update(item.settings)
                    toggle(false)
                  }}
                >
                  <span>{item.title}</span>
                  {!compatible && <small>{t('通道不符', 'Mismatch')}</small>}
                </button>
                {current && (
                  <button
                    type="button"
                    data-testid="trigger-delete-confirm"
                    className="tg-danger"
                    onClick={() => save(items.filter((p) => p !== item))}
                  >
                    <Check />
                    {t('确认删除', 'Delete')}
                  </button>
                )}
                <button
                  type="button"
                  className="tg-icon"
                  data-testid="trigger-delete"
                  title={(current ? t('取消', 'Cancel') : t('移除', 'Remove')) + ' ' + item.title}
                  onClick={() => remove(current ? undefined : item.title)}
                >
                  {current ? <X /> : <Trash2 />}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
function StageTitle({
  letter,
  title,
  children,
}: {
  letter: string
  title: string
  children: ReactNode
}) {
  return (
    <div className="tg-stage-title">
      <b>{letter}</b>
      <strong>{title}</strong>
      {children}
    </div>
  )
}

export function Controls(props: Props) {
  const { t, trace, config: q, update, reset } = props
  const [expanded, expand] = useState(false)
  const change = (patch: Partial<TriggerConfig>) => update({ ...q, ...patch })
  const clocks = trace.signals.filter((s) => s.width === 1)
  return (
    <div className={'tg-controls' + (expanded ? ' tg-expanded' : '')}>
      <button
        type="button"
        className="tg-collapse"
        data-testid="trigger-expand"
        aria-expanded={expanded}
        onClick={() => expand(!expanded)}
      >
        <Filter />
        {t('触发条件', 'Trigger settings')}
        <ChevronDown />
      </button>
      <div className="tg-panel tg-setup">
        <div className="tg-controls-head">
          <h3>{t('触发条件', 'Trigger settings')}</h3>
          <button
            type="button"
            data-testid="trigger-reset"
            className="tg-icon"
            title={t('恢复推荐条件', 'Restore defaults')}
            onClick={reset}
          >
            <RotateCcw />
          </button>
          <Presets {...props} />
        </div>
        <div className="tg-formpart">
          <div className="tg-caption">{t('采样时钟', 'Sample clock')}</div>
          <div className="tg-clock">
            <SignalPicker
              items={clocks}
              id="trigger-clock"
              label={t('采样时钟', 'Clock')}
              selected={q.clock}
              set={(clock) => change({ clock })}
              t={t}
            />
            <select
              aria-label={t('边沿', 'Clock edge')}
              data-testid="trigger-edge"
              value={q.edge}
              onChange={(e) => change({ edge: e.target.value as TriggerConfig['edge'] })}
            >
              <option value="posedge">↑ {t('上升沿', 'Rising')}</option>
              <option value="negedge">↓ {t('下降沿', 'Falling')}</option>
            </select>
            <select
              data-testid="trigger-phase"
              aria-label={t('采样相位', 'Sample phase')}
              value={q.phase}
              onChange={(e) => change({ phase: e.target.value as TriggerConfig['phase'] })}
            >
              <option value="before">{t('沿前', 'Before')}</option>
              <option value="after">{t('沿后', 'After')}</option>
            </select>
          </div>
        </div>
        <div className="tg-formpart">
          <StageTitle letter="A" title={t('起点', 'Arm')}>
            <Amount
              field="hold"
              value={q.hold}
              label={t('连续满足 A 的拍数', 'Consecutive A samples')}
              set={(hold) => change({ hold })}
              lead={t('连续', 'Hold')}
              trail={t('拍', 'cycles')}
            />
          </StageTitle>
          <Terms id="a" terms={q.a} set={(a) => change({ a })} {...{ t, trace }} />
        </div>
        <div className="tg-formpart tg-stage-b">
          {q.b.length > 0 ? (
            <>
              <StageTitle letter="B" title={t('等待', 'Wait for')}>
                <Amount
                  field="window"
                  value={q.window}
                  label={t('等待 B 的拍数', 'Window for B')}
                  set={(window) => change({ window })}
                  lead={t('后续', 'Within')}
                  trail={t('拍内', 'cycles')}
                />
                <button
                  type="button"
                  className="tg-icon"
                  title={t('移除 B，满足 A 即触发', 'Remove B and trigger on A')}
                  data-testid="trigger-remove-b"
                  onClick={() => change({ b: [] })}
                >
                  <X />
                </button>
              </StageTitle>
              <Terms id="b" terms={q.b} set={(b) => change({ b })} {...{ t, trace }} />
            </>
          ) : (
            <button
              type="button"
              className="tg-add"
              data-testid="trigger-enable-b"
              onClick={() => change({ b: [term(q.a[0].signal)] })}
            >
              <Plus />
              {t('再等待条件 B', 'Then wait for B')}
            </button>
          )}
        </div>
        <details className="tg-advanced">
          <summary>{t('观察通道与抑制', 'Watch & holdoff')}</summary>
          <SignalPicker
            items={trace.signals}
            id="trigger-watch"
            label={t('观察通道', 'Watch')}
            blank={t('不附加通道', 'No extra channel')}
            selected={q.watch}
            set={(watch) => change({ watch })}
            t={t}
          />
          <Amount
            field="holdoff"
            min={0}
            value={q.holdoff}
            label={t('重新触发前跳过的拍数', 'Holdoff cycles')}
            set={(holdoff) => change({ holdoff })}
            lead={t('采集结束后跳过', 'Skip the next')}
            trail={t('拍', 'cycles')}
          />
          <p>
            {t(
              '只同时等待一个 B。等待和抑制时不重新检查 A。沿前取前一个 VCD 刻度，沿后取该沿最终值。',
              'One active window at a time. A is ignored while waiting or in holdoff. Before uses the previous VCD tick. After uses the settled edge value.',
            )}
          </p>
          <p>
            {t(
              '数值支持十进制、0x 和 0b。? 忽略对应位。↑、↓、Δ 比较相邻两次采样，Δ 表示数值变化。',
              'Use decimal, 0x or 0b. ? masks a bit. ↑, ↓ and Δ compare adjacent samples. Δ means any known value change.',
            )}
          </p>
        </details>
      </div>
    </div>
  )
}
