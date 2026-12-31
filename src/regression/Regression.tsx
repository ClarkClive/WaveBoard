import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, FileCode2, Play, Square } from 'lucide-react'
import type { T } from '../model.ts'
import { archive, unpack, type Project, type Draft } from '../studio/project.ts'
import {
  defaults,
  header,
  hasContract,
  limits,
  min,
  parameters,
  sameInputs,
  seedDraft,
  validate,
  type Config,
} from './contract.ts'
import { comparable, runCampaign, sameConfig, type Mode } from './engine.ts'
import { meterDesign } from './example.ts'
import { keepRecent, listCampaigns, saveCampaign, type Saved } from './history.ts'
import { History, labels, Results } from './Results.tsx'
import './regression.css'

type Props = { p: Project; t: T; busy: boolean; open: (draft: Draft) => void }

function initial(p: Project) {
  try {
    const config = { ...defaults, ...parameters(p) }
    config.count = Math.min(config.count, limits.first - config.first + 1)
    return config
  } catch {
    return defaults
  }
}
function message(p: Draft, config: Config, t: T) {
  if (!hasContract(p))
    return t(
      '请在测试台内单独一行引入 wb_regression.vh。',
      'Include wb_regression.vh on its own line in your testbench.',
    )
  try {
    parameters(p)
  } catch {
    return t(
      '检测到冲突的 wb_regression.vh。请重命名自定义文件，保留此名称给自动生成的参数。',
      'Conflicting wb_regression.vh. Rename your custom header to reserve this name for generated parameters.',
    )
  }
  try {
    validate(config)
  } catch (e) {
    return t('请检查参数', 'Check settings') + ' · ' + String(e).replace('Error: ', '')
  }
  return ''
}

function Contract({ t }: { t: T }) {
  return (
    <details className="rg-contract">
      <summary>{t('如何接入自己的测试台？', 'Use your own testbench')}</summary>
      <p>
        {t(
          '在测试台模块内加入下面的 include。使用 WB_SEED 初始化确定性随机数发生器，运行 WB_CYCLES 拍，每例只打印一个判定。',
          'Add this include inside the testbench module. Seed a deterministic generator with WB_SEED, run WB_CYCLES cycles and print exactly one verdict per simulation.',
        )}
      </p>
      <pre>
        {
          '`include "wb_regression.vh"\n\n// Pass\n$display("WB_PASS seed=%0d cycles=%0d", WB_SEED, WB_CYCLES);\n\n// Or fail at a 1-based cycle and stop\n$display("WB_FAIL seed=%0d cycle=%0d tick=%0d", WB_SEED, cycle, $time);'
        }
      </pre>
      <p>
        {t(
          '回归时会在临时工作区生成参数头文件。复现副本包含该文件。退出码为 0 但没有有效判定时，结果为无法判定。这里只统计测试台输出，不执行工作台的波形断言。',
          'The runner generates the header in a temporary workspace and includes it in each replay copy. A clean exit without a valid verdict is inconclusive. Studio waveform assertions are separate from testbench results.',
        )}
      </p>
    </details>
  )
}

function Primer({ t, custom }: { t: T; custom: boolean }) {
  return (
    <section className="rg-primer">
      <h3>
        {custom
          ? t('运行当前测试台', 'Run the current testbench')
          : t('8 位音频电平表', '8-bit audio level meter')}
      </h3>
      {custom ? (
        <p>
          {t(
            '每个种子都从独立的初始状态开始。运行后选择任一结果，可在新工程中重放同一组输入。',
            'Every seed starts from a fresh simulation state. Select a result to replay the same inputs in a new project.',
          )}
        </p>
      ) : (
        <>
          <div className="rg-path" aria-label={t('信号路径', 'Signal path')}>
            <div>
              <span>PCM</span>
              <strong>−128 … +127</strong>
            </div>
            <ArrowRight />
            <div>
              <span>{t('绝对值', 'Magnitude')}</span>
              <strong>| x |</strong>
            </div>
            <ArrowRight />
            <div>
              <span>{t('输出范围', 'Output range')}</span>
              <strong>0 … 127</strong>
            </div>
          </div>
          <p>
            {t(
              '随机改变音频输入和使能信号。每个时钟沿后，测试台都会把电路输出与更宽的整数参考值对比。试试原版能否正确处理 −128。',
              'Randomize the sample and enable signal. After each clock edge the bench compares the output with a wider integer reference. Can the original handle −128?',
            )}
          </p>
          <p>
            {t(
              '先运行原版，再选择修正版并保留相同参数。两次结果将自动对比。',
              'Run the original, then select the fixed design with the same settings to compare results.',
            )}
          </p>
        </>
      )}
    </section>
  )
}

export function Regression(props: Props) {
  return <Workspace key={props.p.id} {...props} />
}
function Workspace({ p, t, busy, open }: Props) {
  const supported = useMemo(() => hasContract(p), [p.files])
  const [mode, selectMode] = useState<Mode>(supported ? 'project' : 'original')
  const [config, setConfig] = useState<Config>(() => (supported ? initial(p) : defaults))
  const [history, store] = useState<Saved[]>([])
  const [selected, select] = useState<Saved>()
  const [loading, load] = useState(true)
  const [running, run] = useState(false)
  const [memory, volatile] = useState(false)
  const [error, reportError] = useState('')
  const controller = useRef<AbortController | null>(null)
  const words = labels(t)
  const custom = mode === 'project'
  const source = useMemo(() => (custom ? p : meterDesign(mode === 'fixed')), [mode, p, custom])
  const reason = useMemo(() => message(source, config, t), [source, config, t])
  const locked = loading || running || busy
  const { report } = selected ?? {}
  // Keep decompression out of the per-seed progress path and live source edits.
  const snapshot = useMemo(() => selected && unpack(selected.source), [selected?.source])
  const changed = useMemo(() => !!snapshot && !sameInputs(snapshot, source), [source, snapshot])
  const stale = !!report && (report.mode !== mode || !sameConfig(report.config, config) || changed)
  const previous =
    report &&
    history.find(({ report: prev }) => prev.startedAt < report.startedAt && comparable(report, prev))
      ?.report

  useEffect(() => {
    let active = true
    listCampaigns(p.id)
      .then(
        (items) => {
          if (!active) return
          store(items)
          if (items[0]) {
            select(items[0])
            const prior = items[0].report
            if (prior.mode !== 'project' || supported) {
              selectMode(prior.mode)
              setConfig(prior.config)
            }
          }
        },
        () => {
          if (active) volatile(true)
        },
      )
      .finally(() => {
        if (active) load(false)
      })
    return () => {
      active = false
      controller.current?.abort()
      controller.current = null
    }
  }, [p.id])

  function change(next: Mode) {
    if ((next === 'project') !== custom) setConfig(next === 'project' ? initial(p) : defaults)
    selectMode(next)
    reportError('')
  }
  async function start() {
    if (reason || locked || controller.current) return
    const job = new AbortController()
    controller.current = job
    run(true)
    reportError('')
    try {
      const bytes = archive(source)
      const result = await runCampaign(source, config, {
        mode,
        signal: job.signal,
        progress: (report) => {
          if (controller.current === job) select({ source: bytes, report })
        },
      })
      if (controller.current !== job) return
      const saved = { source: bytes, report: result }
      try {
        const records = await saveCampaign(p.id, saved)
        if (controller.current === job) {
          store(records)
          volatile(false)
        }
      } catch {
        if (controller.current === job) {
          store((prev) => keepRecent([saved, ...prev]))
          volatile(true)
        }
      }
    } catch (e) {
      if (controller.current === job) reportError(String(e))
    } finally {
      if (controller.current === job) {
        controller.current = null
        run(false)
      }
    }
  }
  function edit() {
    try {
      const draft = seedDraft(source, config, config.first)
      draft.name += ' · Seed ' + config.first
      draft.duration = config.cycles * 10 + 6
      open(draft)
    } catch (e) {
      reportError(String(e))
    }
  }
  const fields = {
    first: t('起始种子', 'First seed'),
    count: t('种子数', 'Seeds'),
    cycles: t('每例周期', 'Cycles / seed'),
    timeoutMs: t('限时 (ms/例)', 'Limit (ms/seed)'),
  }

  return (
    <div className="wb-regression" data-testid="regression-panel">
      <section className="rg-setup">
        <div className="rg-line">
          <h2>{t('运行配置', 'Run settings')}</h2>
          <span>{t('本地仿真 · Icarus Verilog', 'Local simulation · Icarus Verilog')}</span>
          <div className="rg-actions">
            {!custom && (
              <button type="button" onClick={edit} disabled={locked || !!reason}>
                <FileCode2 />
                {t('打开示例副本', 'Edit demo copy')}
              </button>
            )}
            {running ? (
              <button
                type="button"
                className="rg-stop"
                data-testid="regression-stop"
                disabled={report?.status !== 'running'}
                onClick={() => controller.current?.abort()}
              >
                <Square />
                {t('停止', 'Stop')}
              </button>
            ) : (
              <button
                type="button"
                className="rg-run"
                disabled={locked || !!reason}
                onClick={start}
                data-testid="regression-run"
              >
                <Play />
                {t('运行回归', 'Run regression')}
              </button>
            )}
          </div>
        </div>
        <fieldset className="rg-controls" disabled={running || loading}>
          <label>
            {t('测试对象', 'Target')}
            <select
              data-testid="regression-mode"
              value={mode}
              onChange={(e) => change(e.target.value as Mode)}
            >
              {(['project', 'original', 'fixed'] as const).map((key) => (
                <option key={key} disabled={key === 'project' && !supported} value={key}>
                  {words.mode[key]}
                  {key === 'project' && !supported ? t(' · 未接入', ' · No include') : ''}
                </option>
              ))}
            </select>
          </label>
          {(Object.keys(fields) as (keyof Config)[]).map((key) => (
            <label key={key}>
              {fields[key]}
              <input
                type="number"
                inputMode="numeric"
                min={min[key]}
                max={limits[key]}
                step={1}
                data-testid={'regression-' + key}
                value={config[key] || ''}
                onChange={(e) => setConfig({ ...config, [key]: Number(e.target.value) })}
              />
            </label>
          ))}
        </fieldset>
        <p>
          {custom ? (
            <>
              {p.bench} · {header} ·{' '}
              {t('仅在仿真副本中生成参数。', 'Parameters are generated only in the simulation copy.')}
            </>
          ) : (
            t(
              '正在使用独立的内置示例。当前工程不会被修改。',
              'Using a separate built-in demo. Your project stays unchanged.',
            )
          )}{' '}
          {t('整批限时 120 秒。', 'Campaign limit 120 s.')}
        </p>
        {busy && (
          <p className="rg-alert">
            {t(
              '工作台正忙，请等待当前任务结束。',
              'Studio is busy. Wait for the current task to finish.',
            )}
          </p>
        )}
        {(reason || error) && (
          <p className="rg-alert" role="alert">
            {reason || error}
          </p>
        )}
        {memory && (
          <p className="rg-alert">
            {t(
              '无法访问本地历史记录，请及时下载结果。',
              'Local history unavailable. Download your results before leaving.',
            )}
          </p>
        )}
      </section>
      <div className="rg-columns">
        <div className="rg-main">
          {selected ? (
            <Results
              key={selected.report.id}
              item={selected}
              previous={previous}
              stale={stale}
              t={t}
              busy={busy || running}
              open={open}
              reuse={
                !sameConfig(selected.report.config, config)
                  ? () => setConfig(selected.report.config)
                  : undefined
              }
            />
          ) : (
            <Primer t={t} custom={custom} />
          )}
          <Contract t={t} />
        </div>
        <History items={history} t={t} id={report?.id} select={select} disabled={running} />
      </div>
    </div>
  )
}
