import { Guide } from './Guide.tsx'
import { release, portableBuild } from '../release.ts'
import { useState, useEffect } from 'react'
import {
  Languages,
  ArrowRight,
  Library,
  BookOpen,
  ChevronLeft,
  HardDrive,
  CodeXml,
  GraduationCap,
  SlidersHorizontal,
} from 'lucide-react'
import { GithubMark } from '../GithubMark.tsx'
import type { T } from '../model.ts'
import { Silicon, BeaconArt } from './Art.tsx'
import './portal.css'
export function setting(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
export function put(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}
export function useLanguage() {
  const [en, set] = useState(() => setting('wb:lang') === 'en')
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN'
  }, [en])
  const t: T = (cn, english) => (en ? english : cn)
  return {
    t,
    toggle: () => {
      put('wb:lang', en ? 'zh' : 'en')
      set(!en)
    },
  }
}
export function Mast({
  t,
  toggle,
  learn = false,
  game = false,
}: {
  t: T
  toggle: () => void
  learn?: boolean
  game?: boolean
}) {
  const [guide, show] = useState(false)
  return (
    <>
      <header className="port-head">
        <div>
          <a className="port-logo" href="./?view=home">
            <img src="./waveboard.svg" width="32" height="32" alt="" />
            WaveBoard
          </a>
          {learn && (
            <a className="port-return" href={game ? './?view=learn' : './?view=home'}>
              <ChevronLeft />
              {game ? t('实验大厅', 'Playground') : t('切换空间', 'Switch')}
            </a>
          )}
          <nav>
            {!learn && (
              <>
                <a className="port-extra" href="./?view=library">
                  <Library />
                  {t('工程库', 'Library')}
                </a>
                <button
                  className="guide-link"
                  data-testid="quick-guide"
                  aria-label={t('快速上手', 'Quick start')}
                  onClick={() => show(true)}
                >
                  <BookOpen />
                  <span>{t('快速上手', 'Quick start')}</span>
                </button>
              </>
            )}
            <button onClick={toggle} title={t('English', '中文')} aria-label={t('English', '中文')}>
              <Languages />
              <span>{t('EN', '中文')}</span>
            </button>
            {learn ? (
              <a className="port-pro" href="./?view=studio">
                <CodeXml />
                {t('专业版', 'Studio')}
              </a>
            ) : (
              <a
                aria-label="GitHub"
                href="https://github.com/ClarkClive/WaveBoard"
                target="_blank"
                rel="noreferrer"
              >
                <GithubMark />
              </a>
            )}
          </nav>
        </div>
      </header>
      {guide && <Guide t={t} close={() => show(false)} />}
    </>
  )
}
export default function Portal() {
  const lang = useLanguage()
  const { t } = lang
  const [remember, mark] = useState(() => ['studio', 'learn'].includes(setting('wb:start') ?? ''))
  const [last, resume] = useState('')
  const [levels, progress] = useState(0)
  useEffect(() => {
    let revision = 0
    const refresh = () => {
      const current = ++revision
      const active = setting('wb:active')
      const n = ['beacon', 'courier', 'crossing'].reduce(
        (sum, id) =>
          sum +
          Math.max(
            0,
            Math.min(id === 'crossing' ? 4 : 6, parseInt(setting('wb:academy:' + id) ?? '0') || 0),
          ),
        0,
      )
      progress(n)
      if (!active) {
        resume('')
        return
      }
      void import('../studio/project.ts')
        .then((m) => m.storedProject(active))
        .then((p) => {
          if (revision === current) resume(p?.name ?? '')
        })
        .catch(() => {})
    }
    const changed = (e: StorageEvent) => {
      if (!e.key || e.key === 'wb:active' || e.key.startsWith('wb:academy:')) refresh()
    }
    refresh()
    window.addEventListener('pageshow', refresh)
    window.addEventListener('storage', changed)
    return () => {
      revision++
      window.removeEventListener('storage', changed)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])
  const [lost, error] = useState(false)
  useEffect(() => {
    document.title = t('WaveBoard · FPGA 开发与学习', 'WaveBoard · FPGA studio & playground')
  }, [t])
  const spaces = [
    {
      key: 'studio',
      tag: 'Studio',
      Icon: SlidersHorizontal,
      Art: Silicon,
      title: t('专业工作台', 'FPGA Studio'),
      desc: t(
        '编写 Verilog，追踪波形，验证每一次设计改动。',
        'Write Verilog, inspect waveforms and test every revision.',
      ),
      label: t('进入工作台', 'Open studio'),
    },
    {
      key: 'learn',
      tag: 'Playground',
      Icon: GraduationCap,
      Art: BeaconArt,
      title: t('电路游乐场', 'Circuit playground'),
      desc: t(
        '点亮灯塔，运送数据，在游戏中学数字电路。',
        'Light a beacon and deliver bits on a clock. Start without code.',
      ),
      label: t('开始探索', 'Start exploring'),
    },
  ]
  return (
    <div className="port-shell">
      <Mast {...lang} />
      <main className="port-body">
        <div className="port-hero">
          <p>
            FPGA <i /> WAVEBOARD {release}
          </p>
          <h1>{t('选择你的工作空间', 'Choose a workspace')}</h1>
          <span>
            {t(
              '从一个逻辑门到完整的电路设计，随时切换。',
              'Start with a logic gate or a full design. Switch at any time.',
            )}
          </span>
        </div>
        <div className="port-pair">
          {spaces.map(({ key, tag, title, Art, Icon, label, desc }) => (
            <a
              key={key}
              className={'port-tile port-' + key}
              href={'./?view=' + key}
              data-testid={'enter-' + key}
              onClick={() => {
                if (remember) put('wb:start', key)
              }}
            >
              <div className="port-illustration">
                <Art />
              </div>
              <div className="port-copy">
                <span className="port-sign">
                  <Icon />
                  {tag}
                </span>
                <h2>{title}</h2>
                <p className={key === 'studio' && last ? 'port-last' : ''}>
                  {key === 'studio' && last ? (
                    <>
                      {t('上次打开', 'Last opened')} · <b title={last}>{last}</b>
                    </>
                  ) : key === 'learn' && levels > 0 ? (
                    <>
                      {t('已完成', 'Completed')} {levels} / 16 {t('关', 'levels')}
                    </>
                  ) : (
                    desc
                  )}
                </p>
                <strong>
                  {key === 'studio' && last
                    ? t('继续工程', 'Resume project')
                    : key === 'learn' && levels > 0
                      ? t('继续探索', 'Continue')
                      : label}
                  <ArrowRight />
                </strong>
              </div>
            </a>
          ))}
        </div>
        <div className="port-preference">
          <label>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => {
                const next = e.target.checked
                mark(next)
                error(!put('wb:start', next ? (setting('wb:start') ?? '') : ''))
              }}
            />
            {t('下次直接进入所选空间', 'Open my selection on the next visit')}
          </label>
          {lost && <span role="status">{t('当前浏览器无法记住偏好', 'Preferences unavailable')}</span>}
        </div>
      </main>
      <footer>
        <span>
          <HardDrive />
          {t('仿真与工程存储都在本机完成', 'Simulation and storage stay on this device')}
        </span>
        {portableBuild() ? (
          <a data-testid="offline-licenses" href="./third-party/">
            {t('离线版 · 工具与许可', 'Offline · Licenses')}
          </a>
        ) : (
          import.meta.env.PROD && (
            <a href="./WaveBoard-Studio.zip" download>
              {t('下载离线版', 'Offline version')}
            </a>
          )
        )}
      </footer>
    </div>
  )
}
