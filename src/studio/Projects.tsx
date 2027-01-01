import { useState, useRef } from 'react'
import {
  ArrowLeftRight,
  Search,
  Drum,
  Equal,
  Copy,
  Trash2,
  Check,
  FileArchive,
  ArchiveRestore,
  ArrowUpRight,
  Cpu,
  GitBranch,
  Radio,
  CircleDot,
  Waves,
  Blocks,
  Layers,
  Cable,
  Monitor,
  Network,
  FolderOpen,
  FilePlus2,
  Download,
  Upload,
} from 'lucide-react'
import { Dialog } from '../Dialogs.tsx'
import { labs } from '../labs/index.ts'

import { empty } from '../labs/core.ts'

import {
  archive,
  createProject,
  importSources,
  saveFile,
  unpack,
  validIdentifier,
  MAX_ARCHIVE_BYTES,
  type Project,
} from './project.ts'
import { definitions } from './hdl.ts'
import type { T } from '../model.ts'
export { labs }
const labIcons = [
  CircleDot,
  Waves,
  Blocks,
  GitBranch,
  Cpu,
  Radio,
  Layers,
  Cable,
  Network,
  Monitor,
  Drum,
  Equal,
  ArrowLeftRight,
]

type Props = {
  p: Project
  all: Project[]
  migrate: () => void
  t: T
  select: (p: Project, run: boolean) => void
  remove: (id: string) => void
  close: () => void
  en: boolean
}
export function Projects({ p, all, migrate, t, select, remove, close, en }: Props) {
  const [query, search] = useState('')
  const visible = labs.filter((l) =>
    [l.id, l.design.top, ...l.title, ...l.description]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase()),
  )
  const [deleting, setDeleting] = useState<string>()
  const [error, setError] = useState('')
  const [backup, setBackup] = useState(false)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const i = en ? 1 : 0
  function nameFor(s: string) {
    let name = s.slice(0, 72),
      k = 2
    while (all.some((item) => item.name === name)) {
      const suffix = ' (' + k++ + ')'
      name = s.slice(0, 72 - suffix.length) + suffix
    }
    return name
  }
  function exportProject() {
    try {
      saveFile(p.name + '.zip', archive(p), 'application/zip')
      setError('')
      setBackup(false)
    } catch (err) {
      setError(
        t(
          '无法生成可恢复的 ZIP。请先逐个下载文件。',
          'Cannot create a restorable ZIP. Download individual files below.',
        ) +
          ' ' +
          (err as Error).message,
      )
      setBackup(true)
    }
  }
  async function importFiles(files: File[]) {
    if (!files.length) return
    setBusy(true)
    setBackup(false)
    setError('')
    try {
      if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) {
        if (files[0].size > MAX_ARCHIVE_BYTES) throw Error('ZIP > 4 MiB')
        const q = unpack(new Uint8Array(await files[0].arrayBuffer()))
        select(createProject({ ...q, name: nameFor(q.name) }), false)
      } else {
        const added = await importSources(files)
        const modules = added.map((f) => ({ ...f, defs: definitions(f.name, f.text) }))
        const rtl = modules.find((f) => f.role === 'rtl')
        const tb = modules.find((f) => f.role === 'tb')
        select(
          createProject({
            ...empty,
            files: added,
            active: rtl?.name ?? added[0].name,
            stimulus: [],
            name: nameFor(files[0].name.split('.')[0]),
            top: rtl?.defs[0]?.module ?? 'top',
            bench: tb?.defs[0]?.module ?? 'tb',
          }),
          false,
        )
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog title={t('工程与实验库', 'Projects and labs')} close={close}>
      <div className="projects">
        <div className="project-buttons">
          <button
            className="primary"
            onClick={() =>
              select(createProject({ ...empty, name: nameFor(t('新建工程', 'Untitled')) }), false)
            }
          >
            <FilePlus2 />
            {t('新建工程', 'New project')}
          </button>
          <button className="outline" onClick={() => input.current?.click()} disabled={busy}>
            <Upload />
            {t('导入 ZIP 或 HDL', 'Import ZIP / HDL')}
          </button>
          <input
            hidden
            multiple
            type="file"
            accept=".zip,.v,.sv,.vl,.vh,.svh,.mem,.hex,.dat,.txt"
            ref={input}
            onChange={(e) => {
              void importFiles([...(e.currentTarget.files ?? [])])
              e.currentTarget.value = ''
            }}
          />
          <button className="outline" onClick={exportProject}>
            <FileArchive />
            {t('导出当前工程', 'Export ZIP')}
          </button>
          <button className="outline" data-testid="backup" disabled={busy} onClick={migrate}>
            <ArchiveRestore />
            {t('备份与迁移', 'Project backup')}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {backup && (
          <div className="project-buttons">
            {p.files.map((file) => (
              <button key={file.name} className="outline" onClick={() => saveFile(file.name, file.text)}>
                <Download />
                {file.name}
              </button>
            ))}
          </div>
        )}
        <h3>
          {t('本机工程', 'On this device')} <small>{all.length}</small>
        </h3>
        <div className="my-projects">
          {all.map((q) => (
            <div key={q.id} className="my-project">
              <button onClick={() => (q.id === p.id ? close() : select(q, false))}>
                <FolderOpen />
                <b>{q.name}</b>
                {q.id === p.id && <Check />}
                <small>
                  {q.files.length} {t('个文件', 'files')}
                </small>
              </button>
              <button
                title={t('复制工程', 'Duplicate')}
                onClick={() => select(createProject({ ...q, name: nameFor(q.name) }), false)}
              >
                <Copy />
              </button>
              {q.id !== p.id &&
                (deleting === q.id ? (
                  <>
                    <button className="danger" onClick={() => remove(q.id)}>
                      {t('确认删除', 'Delete')}
                    </button>
                    <button onClick={() => setDeleting(undefined)}>{t('取消', 'Cancel')}</button>
                  </>
                ) : (
                  <button title={t('移除工程', 'Remove project')} onClick={() => setDeleting(q.id)}>
                    <Trash2 />
                  </button>
                ))}
            </div>
          ))}
        </div>
        <h3>
          {t('工程模板', 'Templates')}{' '}
          <small>{t('每次打开都会生成独立副本', 'Each lab opens as a fresh copy')}</small>
        </h3>
        <div className="quick-find">
          <label>
            <Search />
            <input
              type="search"
              placeholder={t('按名称、模块或功能搜索', 'Search templates by name, module or purpose')}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <a className="outline" href="./?view=challenges">
            <GitBranch />
            {t('打开排错挑战', 'Debug challenges')} <ArrowUpRight />
          </a>
        </div>
        <div className="lab-cards">
          {!visible.length && <p>{t('没有匹配的工程模板', 'No templates found')}</p>}
          {visible.map((lab) => {
            const k = labs.indexOf(lab)
            const Icon = labIcons[k] ?? Cpu
            return (
              <button
                key={lab.id}
                onClick={() =>
                  select(createProject({ ...lab.design, name: nameFor(lab.design.name) }), true)
                }
                data-testid={'lab-' + lab.id}
              >
                <span>
                  <Icon />
                  <small>{String(k + 1).padStart(2, '0')}</small>
                  <ArrowUpRight />
                </span>
                <b>{lab.title[i]}</b>
                <p>{lab.description[i]}</p>
                <small>
                  {lab.design.files.length} {t('个文件', 'files')} · {lab.design.checks.length}{' '}
                  {t('项检查', 'checks')}
                </small>
              </button>
            )
          })}
        </div>
      </div>
    </Dialog>
  )
}

export function Settings({
  p,
  patch,
  t,
  close,
}: {
  p: Project
  patch: (data: Partial<Project>) => void
  t: T
  close: () => void
}) {
  const [error, setError] = useState('')
  return (
    <Dialog title={t('工程配置', 'Project settings')} close={close}>
      <form
        className="settings"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const name = String(form.get('name')).trim(),
            top = String(form.get('top')).trim(),
            bench = String(form.get('bench')).trim()
          if (!name || !validIdentifier(top) || !validIdentifier(bench)) {
            setError(t('请填写工程名和合法的模块名。', 'Enter a name and valid module names.'))
            return
          }
          patch({ name, top, bench, timeout: Number(form.get('timeout')) })
          close()
        }}
      >
        <label>
          {t('工程名', 'Project')}
          <input required maxLength={72} name="name" defaultValue={p.name} />
        </label>
        <label>
          {t('综合顶层模块', 'Synthesis top')}
          <input required name="top" list="rtl-list" defaultValue={p.top} />
        </label>
        <label>
          {t('仿真顶层模块', 'Simulation top')}
          <input required name="bench" list="tb-list" defaultValue={p.bench} />
        </label>
        <label>
          {t('运行超时 (ms)', 'Timeout (ms)')}
          <input type="number" required name="timeout" min={500} max={30000} defaultValue={p.timeout} />
        </label>
        {(['rtl', 'tb'] as const).map((role) => (
          <datalist key={role} id={role + '-list'}>
            {p.files
              .filter((f) => f.role === role)
              .flatMap((f) => definitions(f.name, f.text))
              .map((d, i) => (
                <option key={i} value={d.module} />
              ))}
          </datalist>
        ))}
        <p>
          {t(
            'RTL 和 Testbench 文件共同参与仿真。综合只读取 RTL 与它引用的辅助文件。所有文件保存在当前浏览器，请定期导出 ZIP。',
            'Simulation uses RTL and testbench files. Synthesis reads RTL and referenced data. Export ZIP backups of your browser-local work.',
          )}
        </p>
        {error && <p className="problem">{error}</p>}
        <footer>
          <button type="button" onClick={close}>
            {t('取消', 'Cancel')}
          </button>
          <button className="primary">{t('保存配置', 'Save settings')}</button>
        </footer>
      </form>
    </Dialog>
  )
}
export function StudioGuide({ t, close }: { t: T; close: () => void }) {
  return (
    <Dialog title={t('工作台指南', 'Studio guide')} close={close}>
      <div className="guide">
        <h3>{t('探索与快捷操作', 'Explore and navigate')}</h3>
        <p>
          {t(
            '点左上角 WaveBoard 切换空间。点工程名打开工程列表。按 Ctrl 或 ⌘ 加 K 搜索文件、实验和操作。在右上角的「…」菜单里打开版本快照，逐行比较代码或恢复为副本。复现包可为刚刚成功运行的工程生成可打印报告。',
            'Click WaveBoard to switch workspaces or the project name for local projects. Ctrl or ⌘ + K finds files, labs and actions. Use More actions → Snapshots for line diffs and safe copies. Export the latest successful simulation as a printable review bundle.',
          )}
        </p>
        <h3>{t('定位一次反压错误', 'Debug a stalled transfer')}</h3>
        <p>
          {t(
            '在 AXI4-Stream 模板点“注入故障”，查看自动定位的第 31 行。波形中的 M_AXIS 标出传输编号、阻塞（Ⅱ）和异常（!）。在「分析 → 数据流事务」对比第 02 笔输入和输出，再打开「验证 → 时序断言」，看 65 ns 到 75 ns 发生的变化。「验证 → 缩减激励」可反复仿真筛选必要的阻塞周期。',
            'Inject a fault in the AXI4-Stream template. Inspect line 31 and the M_AXIS row. Numbers indicate transfers, Ⅱ marks stalls and ! marks issues. Compare beat 02 in Stream. Inspect 65 to 75 ns in Temporal, then use Reduce to isolate the relevant stall.',
          )}
        </p>
        <p>
          {t(
            '拖动面板边界调整大小，双击还原。按 Alt 单击源码信号或用 Alt + Enter 搜索波形，选择路径置顶，可在探针中添加监视项。',
            'Drag dividers or double-click to reset. Alt-click an identifier or press Alt + Enter to look up traces. Pick a path to pin it and add it to Watch.',
          )}
        </p>
        <a className="text-link" href="./?lab=stream">
          <ArrowLeftRight />
          AXI4-Stream
        </a>
        <a className="text-link" href="./?view=challenges">
          <GitBranch />
          {t('六道电路排错挑战', 'Six circuit challenges')}
        </a>
        <a className="text-link" href="./?lab=pulse">
          <Drum />
          {t('Pulse 音序器', 'Pulse sequencer')}
        </a>
        <h3>{t('从开关到波形', 'From switch to waveform')}</h3>
        <p>
          {t(
            '在环形计数器里，把橙色游标拖到 0 ns。点击 SW0，再看第一个时钟上升沿后的 LED。每次拨动都会在游标处写入一次输入事件并重新仿真。按键按一次为按下，再按为松开。',
            'In Orbit, seek to 0 ns and flip SW0. Inspect the LEDs after the first clock edge. Clicking a switch or button writes an input event and reruns simulation. Toggle a button again to release it.',
          )}
        </p>
        <p>
          {t(
            '激励文件 wb_stim.vh 由时间线生成。记录使用测试平台的时间单位，交互模板统一为 1 ns。输入最好放在采样沿之前。导入 VCD 只能回放。',
            'The timeline generates wb_stim.vh. Editable samples use 1 ns units. Change inputs before sampling edges. Imported VCDs support playback only.',
          )}
        </p>
        <h3>{t('编辑与仿真', 'Edit and simulate')}</h3>
        <p>
          {t(
            '在文件区可新建、导入、改名或生成测试平台。导入工程后先核对综合与仿真顶层。仿真需要 $dumpfile 和 $dumpvars 才能生成波形。运行前请先阅读第三方源码。',
            'Use the file tree to import, rename or generate a testbench. Check both top modules. Include $dumpfile and $dumpvars for waveform capture. Review external code before running it.',
          )}
        </p>
        {[
          [t('运行仿真', 'Run simulation'), 'Ctrl / ⌘ + Enter'],
          [t('保存工程', 'Save project'), 'Ctrl / ⌘ + S'],
          [t('代码补全', 'Complete code'), 'Ctrl + Space'],
          [t('全工程查找', 'Find in project'), 'Ctrl / ⌘ + Shift + F'],
          [t('退出专注编辑', 'Exit focus mode'), 'Esc'],
          [t('在编辑器内查找', 'Find in file'), 'Ctrl / ⌘ + F'],
          [t('波形定位', 'Step trace'), '← / →'],
          [t('测量时间差', 'Measure Δt'), t('Shift + 单击', 'Shift + click')],
        ].map(([n, k]) => (
          <div key={n} className="shortcut">
            {n}
            <kbd>{k}</kbd>
          </div>
        ))}
        <h3>{t('验证、综合与交付', 'Verify and synthesize')}</h3>
        <p>
          {t(
            '验证页支持添加检查、固定对照波形和比较下一次结果。协议页可以从数字信号还原串行数据。综合页使用 Yosys 生成通用逻辑网表。硬件页可导出 Quartus 工程，实际布局布线、时序分析与烧录仍由厂商工具完成。',
            'Add checks and compare traces in Verify. Decode serial buses in Protocols. Yosys generates a generic netlist. Export a Quartus project in Hardware. Use vendor software for place and route, timing and programming.',
          )}
        </p>
        <a
          className="text-link"
          target="_blank"
          rel="noreferrer"
          href="https://github.com/ClarkClive/WaveBoard/blob/main/docs/labs.md"
        >
          <ArrowUpRight />
          {t('实验手册', 'Lab handbook (Chinese)')}
        </a>
        {import.meta.env.PROD && !document.querySelector('meta[name="waveboard-portable"]') && (
          <a className="text-link" href="./WaveBoard-Studio.zip" download>
            <Download />
            {t('下载完整离线工作台 · Node.js 24', 'Portable studio · Node.js 24')}
          </a>
        )}
        <a className="text-link" href="./?view=scope" target="_blank" rel="noreferrer">
          <Waves />
          {t('独立 VCD 查看器', 'Standalone VCD viewer')}
        </a>
        {import.meta.env.PROD && (
          <a className="text-link" href="./WaveBoard.html" download>
            <Download />
            {t('下载离线回放器', 'Download offline viewer')}
          </a>
        )}
      </div>
    </Dialog>
  )
}
