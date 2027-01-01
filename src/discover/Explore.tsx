import { release } from '../release.ts'
import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  CircuitBoard,
  Cpu,
  FilePlus2,
  FolderClosed,
  FolderOpen,
  HardDrive,
  Languages,
  Library,
  ListFilter,
  Monitor,
  Network,
  PanelsTopLeft,
  Radio,
  Search,
  Timer,
  Workflow,
  Wrench,
  X,
} from 'lucide-react'
import { GithubMark } from '../GithubMark.tsx'
import { labs } from '../labs/index.ts'
import { challenges, challengeProgress } from '../challenges/index.ts'
import { getProjects, type Project } from '../studio/project.ts'
import { Bay } from './Scene.tsx'
import type { T } from '../model.ts'
import './discover.css'
import './library.css'

const repo = 'https://github.com/ClarkClive/WaveBoard'
function setting(key: string) {
  try {
    return localStorage.getItem('wb:' + key)
  } catch {
    return null
  }
}
const portable = !!document.querySelector('meta[name="waveboard-portable"]')

const categories = [
  { name: ['全部用途', 'All applications'], icon: ListFilter, ids: [] },
  {
    name: ['数据通路与验证', 'Datapath & verification'],
    icon: Workflow,
    ids: ['stream', 'equiv', 'fifo'],
  },
  { name: ['通信接口', 'Serial interfaces'], icon: Radio, ids: ['uart', 'spi', 'i2c'] },
  { name: ['处理器与运算', 'Processor & arithmetic'], icon: Cpu, ids: ['cpu', 'alu'] },
  { name: ['时序与控制', 'Sequential logic'], icon: CircuitBoard, ids: ['pwm', 'fsm', 'orbit'] },
  { name: ['音视频输出', 'Video & audio'], icon: Monitor, ids: ['video', 'pulse'] },
]
const order = categories.flatMap((c) => c.ids)
const templates = [...labs].sort(
  (a, b) => (order.indexOf(a.id) + 1 || Infinity) - (order.indexOf(b.id) + 1 || Infinity),
)
const examples = [
  {
    key: 'stream',
    lab: 'stream',
    icon: ArrowLeftRight,
    label: ['AXI4-Stream 事务', 'AXI4-Stream transfers'],
    module: 'axis_pipe',
  },
  {
    key: 'properties',
    lab: 'stream',
    icon: Timer,
    label: ['时序断言', 'Temporal assertions'],
    module: 'axis_pipe',
  },
  { key: 'paths', lab: 'pwm', icon: Network, label: ['逻辑路径分析', 'Logic paths'], module: 'pwm8' },
]
const pages = ['library', 'projects', 'challenges'] as const
type Page = (typeof pages)[number] | 'explore'
function activeTab(): Page {
  const params = new URL(location.href).searchParams
  const view = params.get('view')
  if (view === 'explore' || params.has('scene')) return 'explore'
  return pages.find((p) => p === view) ?? 'library'
}
function rank(n: number, t: T) {
  return [t('入门', 'Starter'), t('进阶', 'Intermediate'), t('深入', 'Advanced')][n - 1]
}
export default function Explore() {
  const [en, language] = useState(() => setting('lang') === 'en')
  const t: T = (zh, english) => (en ? english : zh)
  const i = en ? 1 : 0
  const [current, page] = useState(activeTab)
  const [projects, setProjects] = useState<Project[]>([])
  const [error, fail] = useState(false)
  const [completed, progress] = useState(challengeProgress)
  const [query, filter] = useState('')
  const [level, sort] = useState(0)
  const [category, group] = useState(0)
  const next = challenges.find((l) => !completed.includes(l.id))
  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return
      void getProjects().then(
        (data) => {
          fail(false)
          const key = setting('active')
          setProjects(
            data.sort(
              (a, b) => Number(b.id === key) - Number(a.id === key) || a.name.localeCompare(b.name),
            ),
          )
        },
        () => fail(true),
      )
      progress(challengeProgress())
    }
    const back = () => {
      page(activeTab())
      filter('')
      sort(0)
      group(0)
      refresh()
    }
    window.addEventListener('pageshow', back)
    window.addEventListener('popstate', back)
    document.addEventListener('visibilitychange', refresh)
    refresh()
    return () => {
      window.removeEventListener('pageshow', back)
      window.removeEventListener('popstate', back)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN'
    document.title = 'WaveBoard · ' + (en ? 'FPGA studio' : 'FPGA 开发与仿真平台')
    try {
      localStorage.setItem('wb:lang', en ? 'en' : 'zh')
    } catch {
      /* optional */
    }
  }, [en])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        document.getElementById('find-lab') &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k'
      ) {
        e.preventDefault()
        document.getElementById('find-lab')?.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  const labels = {
    library: t('工程模板', 'Templates'),
    projects: t('我的工程', 'Projects'),
    challenges: t('排错挑战', 'Debug challenges'),
    explore: t('VGA 演示', 'VGA demo'),
  }
  const local = current === 'projects'
  const library = current === 'library'
  const mission = current === 'challenges'
  const search = query.trim().toLowerCase()
  const visible = projects.filter((p) =>
    [p.name, p.top, p.bench, ...p.files.map((f) => f.name)].join(' ').toLowerCase().includes(search),
  )
  const items = (
    mission ? challenges : search && !category ? [...templates, ...challenges] : templates
  ).filter((l) => {
    if (level && l.level !== level) return false
    if (category && !categories[category].ids.includes(l.id)) return false
    return [l.id, ...l.title, ...l.description, l.design.top, ...l.design.files.map((f) => f.name)]
      .join(' ')
      .toLowerCase()
      .includes(search)
  })
  function reset() {
    filter('')
    sort(0)
    group(0)
  }
  function switchTo(k: Page) {
    if (current === k) return
    const url = new URL('./', location.href)
    url.searchParams.set('view', k)
    history.pushState(null, '', url)
    page(k)
    reset()
    window.scrollTo(0, 0)
  }
  const count = local ? visible.length : items.length
  const studio = projects.length ? t('继续设计', 'Resume') : t('打开工作台', 'Open studio')
  return (
    <div className="wb-lib">
      <header className="lib-header">
        <a className="lib-brand" href="./?view=home">
          <img src="./waveboard.svg" width="27" height="27" alt="" />
          WaveBoard
        </a>
        <span className="lib-crumb">
          <Library />
          {t('工程资源库', 'Project library')}
        </span>
        <div className="lib-tools">
          <button
            title={t('English', '中文')}
            aria-label={t('English', '中文')}
            onClick={() => language(!en)}
          >
            <Languages />
          </button>
          <a href={repo} target="_blank" rel="noreferrer" title="GitHub" aria-label="GitHub">
            <GithubMark />
          </a>
          <a className="lib-primary" href="./?view=studio" title={projects[0]?.name ?? studio}>
            {studio}
            <ArrowUpRight />
          </a>
        </div>
      </header>
      <main className="lib-shell">
        <div className="lib-tabs" aria-label={t('浏览资源', 'Browse library')}>
          {pages.map((k) => (
            <button key={k} aria-pressed={current === k} onClick={() => switchTo(k)}>
              {labels[k]}
              {k === 'challenges' && (
                <small aria-hidden="true">
                  {completed.length}/{challenges.length}
                </small>
              )}
            </button>
          ))}
          <a
            className="lib-bay"
            href="./?view=explore"
            aria-current={current === 'explore' ? 'page' : undefined}
            title={labels.explore}
          >
            <Monitor />
            {labels.explore}
          </a>
        </div>
        {current === 'explore' ? (
          <div className="discover">
            <Bay t={t} />
          </div>
        ) : (
          <>
            <div className="lib-options">
              <label className="lib-search">
                <Search />
                <input
                  id="find-lab"
                  type="search"
                  placeholder={
                    local
                      ? t('工程、模块或文件', 'Project, module or file')
                      : t('按名称、模块或描述搜索', 'Search names, modules or descriptions')
                  }
                  value={query}
                  onChange={(e) => filter(e.target.value)}
                />
                {query ? (
                  <button aria-label={t('清空搜索', 'Clear search')} onClick={() => filter('')}>
                    <X />
                  </button>
                ) : (
                  <kbd>Ctrl K</kbd>
                )}
              </label>
              {!local && (
                <div className="lib-level">
                  {[0, 1, 2, 3].map((n) => (
                    <button key={n} aria-pressed={level === n} onClick={() => sort(n)}>
                      {n === 0 ? t('全部难度', 'All levels') : rank(n, t)}
                    </button>
                  ))}
                </div>
              )}
              {!mission && (
                <div className="lib-new">
                  <a href="./?view=studio&panel=projects">
                    <FolderOpen />
                    {t('导入与管理', 'Import or manage')}
                  </a>
                  <a className="lib-primary" href="./?new=1">
                    <FilePlus2 />
                    {t('新建工程', 'New project')}
                  </a>
                </div>
              )}
              {mission && next && (
                <a className="lib-next lib-primary" href={'./?challenge=' + next.id}>
                  {t('下一项', 'Next challenge')}
                  <ArrowRight />
                </a>
              )}
            </div>
            <div className="lib-workspace">
              <aside className="lib-sidebar">
                {library && (
                  <div className="lib-groups">
                    <h2>{t('工程用途', 'Application')}</h2>
                    <select
                      aria-label={t('工程用途', 'Application')}
                      value={category}
                      onChange={(e) => group(Number(e.target.value))}
                    >
                      {categories.map(({ name, ids }, n) => (
                        <option key={name[1]} value={n}>
                          {name[i]} ·{' '}
                          {n ? templates.filter((l) => ids.includes(l.id)).length : templates.length}
                        </option>
                      ))}
                    </select>
                    {categories.map(({ name, icon: Icon, ids }, n) => (
                      <button key={name[1]} aria-pressed={category === n} onClick={() => group(n)}>
                        <Icon />
                        {name[i]}
                        <small>
                          {n ? templates.filter((l) => ids.includes(l.id)).length : templates.length}
                        </small>
                      </button>
                    ))}
                  </div>
                )}
                {local && (
                  <div className="lib-storage">
                    <h2>
                      <HardDrive />
                      {t('本机存储', 'Browser storage')}
                    </h2>
                    <p>
                      {error
                        ? t(
                            '无法读取本机存储。请在工作台导出 ZIP 保存。',
                            'Storage unavailable. Export your projects as ZIPs in the studio.',
                          )
                        : t(
                            '工程保存在当前浏览器。清理站点数据或换设备前，请先导出工程 ZIP。',
                            'Projects stay in this browser. Export a ZIP before clearing site data or switching devices.',
                          )}
                    </p>
                  </div>
                )}
                {mission && (
                  <div className="lib-storage">
                    <h2>
                      <CheckCircle2 />
                      {t('本机进度', 'Local progress')}{' '}
                      <small>
                        {completed.length} / {challenges.length}
                      </small>
                    </h2>
                    <progress max={challenges.length} value={completed.length} />
                    <p>
                      {t(
                        '根据第一个失败的检查定位问题。只修改设计文件，保留测试平台并重新仿真。',
                        'Locate the first failing check. Edit only the design files, keep the testbench intact and rerun the simulation.',
                      )}
                    </p>
                  </div>
                )}
                <div className="lib-starters">
                  <h2>{t('分析示例', 'Analysis examples')}</h2>
                  {examples.map(({ key, lab, icon: Icon, label, module }) => (
                    <a key={key} data-testid={'feature-' + key} href={'./?lab=' + lab + '&tool=' + key}>
                      <Icon />
                      <span>
                        {label[i]}
                        <code>{module}</code>
                      </span>
                      <ArrowUpRight />
                    </a>
                  ))}
                </div>
                <a className="lib-scope" href="./?view=scope">
                  <Activity />
                  {t('独立波形查看器', 'VCD viewer')}
                  <ArrowUpRight />
                </a>
              </aside>
              <section className={'lib-browser' + (local ? ' lib-local' : '')}>
                <div className="lib-summary">
                  <h1>{labels[current]}</h1>
                  <span aria-live="polite">{count}</span>
                  <small>
                    {local
                      ? t('在工作台打开', 'Open in studio')
                      : t('打开时创建独立副本', 'Each selection creates a copy')}
                  </small>
                </div>
                <div className="lib-columns" aria-hidden="true">
                  <span>{local ? t('工程', 'Project') : t('名称', 'Name')}</span>
                  <span>{t('顶层模块', 'Top module')}</span>
                  <span>{local ? t('文件数', 'Files') : t('难度', 'Level')}</span>
                  <span>{t('断言', 'Checks')}</span>
                  <span>{t('操作', 'Action')}</span>
                </div>
                <div className="catalog">
                  {local
                    ? visible.map((q) => (
                        <a key={q.id} href={'./?view=studio&resume=' + encodeURIComponent(q.id)}>
                          <span className="lib-desc">
                            <FolderClosed />
                            <span>
                              <strong>{q.name}</strong>
                              <small>{q.files.map((f) => f.name).join(' · ')}</small>
                            </span>
                          </span>
                          <code>{q.top}</code>
                          <span>{q.files.length}</span>
                          <span>{q.checks.length}</span>
                          <span className="lib-open">
                            {t('打开', 'Open')}
                            <ChevronRight />
                          </span>
                        </a>
                      ))
                    : items.map((l) => {
                        const debug = challenges.some((v) => v.id === l.id)
                        const done = debug && completed.includes(l.id)
                        const Icon = done
                          ? Check
                          : debug
                            ? Wrench
                            : (categories.find((c) => c.ids.includes(l.id))?.icon ?? PanelsTopLeft)
                        const href = debug
                          ? './?challenge=' + l.id
                          : './?lab=' +
                            l.id +
                            (['cpu', 'equiv', 'pulse'].includes(l.id) ? '&focus=feature' : '')
                        return (
                          <a key={l.id} data-testid={'catalog-' + l.id} href={href}>
                            <span className="lib-desc">
                              <Icon className={done ? 'lib-good' : debug ? 'lib-debug' : ''} />
                              <span>
                                <strong>
                                  {l.title[i]}
                                  {done && <em>{t('已完成', 'Solved')}</em>}
                                </strong>
                                <small>{l.description[i]}</small>
                              </span>
                            </span>
                            <code>{l.design.top}</code>
                            <span>{rank(l.level, t)}</span>
                            <span>{l.design.checks.length}</span>
                            <span className="lib-open">
                              {debug ? t('排错', 'Debug') : t('打开', 'Open')}
                              <ChevronRight />
                            </span>
                          </a>
                        )
                      })}
                </div>
                {!count && (
                  <div className="lib-empty">
                    {local && !search
                      ? t('还没有本机工程。', 'No local projects yet.')
                      : t('没有符合条件的结果。', 'No matching results.')}
                    {local && !search ? (
                      <button onClick={() => switchTo('library')}>
                        {t('浏览模板', 'Browse templates')}
                        <ArrowRight />
                      </button>
                    ) : (
                      <button onClick={reset}>{t('清除筛选', 'Clear filters')}</button>
                    )}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
        <footer className="lib-footer">
          <span>
            <HardDrive />
            {t('本地运行', 'Runs locally')}
          </span>
          <a
            href={repo + '/blob/main/' + (en ? 'docs/README.en.md' : 'docs/labs.md')}
            target="_blank"
            rel="noreferrer"
          >
            <BookOpen />
            {t('实验手册', 'Guide')}
          </a>
          {import.meta.env.PROD && !portable && (
            <a href="./WaveBoard-Studio.zip" download>
              <ArrowDownToLine />
              {t('离线工作台', 'Offline studio')}
            </a>
          )}
          {import.meta.env.PROD && <a href="./third-party/">{t('工具与许可', 'Licenses')}</a>}
          <span>WaveBoard {release}</span>
        </footer>
      </main>
    </div>
  )
}
