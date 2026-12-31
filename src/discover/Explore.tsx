import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownToLine,
  Check,
  ChevronRight,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Languages,
  LockKeyhole,
  Search,
  Wrench,
  Layers3,
  LayoutGrid,
  BookOpen,
  Play,
  Activity,
} from 'lucide-react'
import { GithubMark } from '../GithubMark.tsx'
import { labs } from '../labs/index.ts'
import { challenges, challengeProgress } from '../challenges/index.ts'
import { getProjects, type Project } from '../studio/project.ts'
import { Bay } from './Scene.tsx'
import { Engraving } from './Engravings.tsx'
import type { T } from '../model.ts'
import './discover.css'

const repo = 'https://github.com/ClarkClive/WaveBoard'
function setting(key: string) {
  try {
    return localStorage.getItem('wb:' + key)
  } catch {
    return null
  }
}
const portable = !!document.querySelector('meta[name="waveboard-portable"]')
const featured = [
  {
    id: 'pulse',
    tag: '01   /   SEQUENCER',
    label: ['编一段 16 步节奏', 'Build a 16-step beat'],
    subtitle: ['编辑音轨，听听电路的输出。', 'Edit the pattern. Hear the simulated beat.'],
  },
  {
    id: 'cpu',
    tag: '02   /   PROCESSOR',
    label: ['跟踪一颗迷你 CPU', 'Step through a tiny CPU'],
    subtitle: ['从汇编到寄存器，逐条追踪指令。', 'Follow each instruction from ROM to registers.'],
  },
  {
    id: 'equiv',
    tag: '03   /   EQUIVALENCE',
    label: ['找到漏测的输入', 'Find a missed input'],
    subtitle: ['仿真通过了，两个电路真的等价吗？', 'Tests passed. Are the circuits equivalent?'],
  },
] as const
const catalog = [...labs, ...challenges]
const pages = ['explore', 'challenges', 'projects'] as const
type Page = (typeof pages)[number]
function activeTab(): Page {
  const key = new URL(location.href).searchParams.get('view')
  return pages.find((k) => k === key) ?? 'explore'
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
  const next = challenges.find((l) => !completed.includes(l.id))
  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return
      void getProjects().then(
        (data) => {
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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        document.getElementById('find-lab')?.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const visible = projects.filter((p) =>
    (p.name + ' ' + p.top + ' ' + p.files.map((f) => f.name).join(' '))
      .toLowerCase()
      .includes(query.toLowerCase()),
  )
  const tabNames = {
    explore: t('探索', 'Explore'),
    challenges: t('排错挑战', 'Debug challenges'),
    projects: t('我的工程', 'Projects'),
  }
  function switchTo(k: Page) {
    if (current === k) return
    const url = new URL('./', location.href)
    if (k !== 'explore') url.searchParams.set('view', k)
    history.pushState(null, '', url)
    page(k)
    filter('')
    sort(0)
    window.scrollTo(0, 0)
  }
  const experiments = (current === 'challenges' ? challenges : query ? catalog : labs).filter((l) => {
    if (level && level !== l.level) return false
    return [l.id, ...l.title, ...l.description, l.design.top]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase())
  })
  const buttonText = projects.length ? t('继续设计', 'Resume') : t('打开工作台', 'Open studio')
  const search = (
    <label className="lab-search">
      <Search />
      <input
        id="find-lab"
        type="search"
        placeholder={
          current === 'projects' ? t('工程名或文件名', 'Project or file') : t('搜索实验', 'Find a lab')
        }
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
      {!query && <kbd>Ctrl K</kbd>}
    </label>
  )
  return (
    <div className="discover">
      <div className="deck-mast">
        <nav>
          <a className="brand" href="./">
            <img src="./waveboard.svg" width="32" height="32" alt="" />
            WaveBoard<small>FPGA STUDIO</small>
          </a>
          <div className="deck-tabs">
            {pages.map((k) => (
              <button key={k} aria-pressed={k === current} onClick={() => switchTo(k)}>
                {tabNames[k]}
                {k === 'challenges' && (
                  <small>
                    {completed.length}/{challenges.length}
                  </small>
                )}
              </button>
            ))}
          </div>
          <div className="deck-tools">
            <button
              title={t('English', '中文')}
              aria-label={t('English', '中文')}
              onClick={() => language(!en)}
            >
              <Languages />
            </button>
            <a href={repo} target="_blank" rel="noreferrer" aria-label="GitHub" title="GitHub">
              <GithubMark />
            </a>
            <a className="work-link" href="./?view=studio" title={projects[0]?.name ?? buttonText}>
              {buttonText}
              <ArrowUpRight />
            </a>
          </div>
        </nav>
      </div>
      <main>
        {current === 'explore' && (
          <>
            <Bay t={t} />
            <div className="deck-heading">
              <h2>{t('精选实验', 'Featured labs')}</h2>
              <button onClick={() => switchTo('challenges')}>
                <Wrench />
                {t('试试排错挑战', 'Try a debug challenge')}
                <ArrowRight />
              </button>
            </div>
            <div className="featured">
              {featured.map((l) => (
                <a
                  href={'./?lab=' + l.id + '&focus=feature'}
                  key={l.id}
                  className={'spot ' + l.id}
                  data-testid={'feature-' + l.id}
                >
                  <span className="spot-visual">
                    <Engraving name={l.id} />
                  </span>
                  <span className="spot-text">
                    <small>{l.tag}</small>
                    <strong>
                      {l.label[i]}
                      <ArrowUpRight />
                    </strong>
                    <span>{l.subtitle[i]}</span>
                  </span>
                </a>
              ))}
            </div>
          </>
        )}
        {current === 'challenges' && (
          <section className="mission-intro">
            <div>
              <div className="kicker">
                <Wrench /> DEBUG CHALLENGES
              </div>
              <h1>{t('修好一块电路。', 'Fix a broken circuit.')}</h1>
              <p>
                {t(
                  '看第一处错误，沿波形找到原因。只改设计文件，重新运行所有测试。',
                  'Trace the first mismatch. Edit the design, leave the testbench intact, and run it again.',
                )}
              </p>
            </div>
            <div className="score">
              <b>
                {completed.length} / {challenges.length}
              </b>
              <span>{t('本机已完成', 'solved locally')}</span>
              <div>
                {challenges.map((ch) => (
                  <i key={ch.id} className={completed.includes(ch.id) ? 'done' : ''} />
                ))}
              </div>
              <a className="get-started" href={'./?challenge=' + (next?.id ?? challenges[0].id)}>
                {next ? t('开始下一题', 'Next challenge') : t('再来一次', 'Play again')}
                <ArrowRight />
              </a>
            </div>
          </section>
        )}
        {current !== 'projects' ? (
          <>
            <div className="deck-heading catalog-bar">
              <h2>
                {current === 'explore' ? t('实验库', 'All labs') : t('挑战列表', 'Challenges')}
                <small>{experiments.length}</small>
              </h2>
              <div className="difficulty">
                {[0, 1, 2, 3].map((n) => (
                  <button onClick={() => sort(n)} aria-pressed={level === n} key={n}>
                    {n === 0 ? t('全部', 'All') : rank(n, t)}
                  </button>
                ))}
              </div>
              {search}
            </div>
            <div className="catalog">
              {experiments.map((l) => {
                const challenge = challenges.includes(l)
                const done = challenge && completed.includes(l.id)
                const Icon = done ? Check : challenge ? Wrench : Layers3
                return (
                  <a
                    key={l.id}
                    href={'./?' + (challenge ? 'challenge' : 'lab') + '=' + l.id}
                    data-testid={'catalog-' + l.id}
                  >
                    <div className={done ? 'done' : ''}>
                      <Icon />
                    </div>
                    <span>
                      <strong>{l.title[i]}</strong>
                      <span>{l.description[i]}</span>
                    </span>
                    <small>{done ? t('已完成', 'Solved') : rank(l.level, t)}</small>
                    <ChevronRight />
                  </a>
                )
              })}
            </div>
            {!experiments.length && (
              <div className="empty-library">
                {t('没有找到符合条件的实验。', 'No labs match these filters.')}
                <button
                  onClick={() => {
                    filter('')
                    sort(0)
                  }}
                >
                  {t('清除筛选', 'Clear filters')}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="deck-heading my-heading">
              <h1>{tabNames.projects}</h1>
              {search}
            </div>
            <div className="new-links">
              <a className="get-started" href="./?new=1">
                <FilePlus2 />
                {t('新建工程', 'New project')}
              </a>
              <a href="./?view=studio&panel=projects">
                <FolderOpen />
                {t('导入或管理', 'Import or manage')}
              </a>
              <a href="./?view=scope">
                <Activity />
                {t('独立波形查看器', 'Trace viewer')}
              </a>
            </div>
            <p className="device-note">
              <HardDrive />
              {error
                ? t('浏览器存储不可用。请导出 ZIP 保存。', 'Storage unavailable. Export a ZIP backup.')
                : t(
                    '工程保存在当前浏览器。请使用 ZIP 备份或迁移。',
                    'Projects live in this browser. Export ZIP backups before changing devices.',
                  )}
            </p>
            <div className="catalog project-list">
              {visible.map((q) => (
                <a key={q.id} href={'./?view=studio&resume=' + encodeURIComponent(q.id)}>
                  <div>
                    <LayoutGrid />
                  </div>
                  <span>
                    <strong>{q.name}</strong>
                    <span>
                      {q.top} · {q.files.length} {t('个文件', 'files')} · {q.checks.length}{' '}
                      {t('项检查', 'checks')}
                    </span>
                  </span>
                  <Play />
                </a>
              ))}
            </div>
            {!visible.length && (
              <div className="empty-library">
                {query
                  ? t('没有匹配的工程。', 'No projects found.')
                  : t('打开一个实验，在这里继续。', 'Open a lab and pick up here.')}
                <button onClick={() => switchTo('explore')}>
                  {t('浏览实验', 'Explore labs')}
                  <ArrowRight />
                </button>
              </div>
            )}
          </>
        )}
        <footer className="deck-foot">
          <span>
            <LockKeyhole />
            {t('在浏览器本地运行', 'Runs locally in your browser')}
          </span>
          <span>WaveBoard 3.0</span>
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
        </footer>
      </main>
    </div>
  )
}
