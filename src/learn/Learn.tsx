import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Music2,
  Ship,
  Lightbulb,
  ChevronRight,
  ArrowLeft,
  SlidersHorizontal,
  ArrowUpRight,
} from 'lucide-react'
import { BeaconArt, CourierArt } from '../portal/Art.tsx'
import { Mast, put, setting, useLanguage } from '../portal/Portal.tsx'
import { createProject, getProjects, saveProject, type Draft } from '../studio/project.ts'
import './learn.css'
import type { T } from '../model.ts'

const Beacon = lazy(() => import('./beacon/Beacon.tsx').then((m) => ({ default: m.Beacon })))
const Courier = lazy(() => import('./courier/Courier.tsx').then((m) => ({ default: m.Courier })))
const Crossing = lazy(() => import('./crossing/Crossing.tsx').then((m) => ({ default: m.Crossing })))
const CrossingArt = lazy(() => import('./crossing/Scene.tsx').then((m) => ({ default: m.CrossingArt })))
const key = 'wb:academy:'
const levelCount = (id: string) => (id === 'crossing' ? 4 : 6)
const completed = (id: string) =>
  Math.min(levelCount(id), Math.max(0, Number.parseInt(setting(key + id) ?? '0') || 0))

function Bits({ t }: { t: T }) {
  const [value, set] = useState(0)
  const [index, change] = useState(() => completed('bits') % 6)
  const [hint, show] = useState(false)
  const targets = [5, 12, 42, 85, 160, 237]
  const target = targets[index],
    won = value === target
  return (
    <section className="bit-play">
      <div className="bit-level" aria-label={t('练习进度', 'Practice progress')}>
        {targets.map((_, i) => (
          <i key={i} data-active={i <= index} />
        ))}
        <span>{index + 1} / 6</span>
      </div>
      <h1>{t('八盏小灯', 'Eight lights')}</h1>
      <p>
        {t(
          '每盏灯下面的数字是它的分值。让所有亮灯的分值加起来等于目标。',
          'Each light is worth the number below it. Switch on a set of lights that adds up to the target.',
        )}
      </p>
      <div className="bit-board">
        <div className="bit-score">
          <span>
            {t('目标', 'Target')} <b>{target}</b>
          </span>
          <span>
            {t('当前', 'Sum')} <b>{value}</b>
          </span>
          <code>8'b{value.toString(2).padStart(8, '0')}</code>
        </div>
        <div className="bit-cells">
          {[128, 64, 32, 16, 8, 4, 2, 1].map((n) => (
            <button
              key={n}
              data-testid={'bit-' + n}
              aria-pressed={!!(value & n)}
              aria-label={t('分值 ', 'Weight ') + n}
              onClick={() => {
                const next = value ^ n
                if (next === target) put(key + 'bits', String(Math.max(index + 1, completed('bits'))))
                set(next)
              }}
            >
              <i />
              <span>{value & n ? 1 : 0}</span>
              <b>{n}</b>
            </button>
          ))}
        </div>
        <div className="bit-note" role="status">
          {won ? (
            <>
              <Check />
              {index === 5
                ? t('六题都完成了！', 'All six solved!')
                : t('正好！换一个数字试试。', 'Exactly right. Try another number.')}
            </>
          ) : hint ? (
            t('从最大的灯开始。', 'Start with the largest light. ') +
            t('下一步，', 'Next, ') +
            (target & (2 ** Math.floor(Math.log2(target ^ value)))
              ? t('打开 ', 'turn on ')
              : t('关掉 ', 'turn off ')) +
            2 ** Math.floor(Math.log2(target ^ value))
          ) : value > target ? (
            t('比目标多 ', 'Over by ') + (value - target)
          ) : (
            t('还差 ', 'Still need ') + (target - value)
          )}
        </div>
      </div>
      <div className="bit-controls">
        <button
          onClick={() => {
            set(0)
            show(false)
          }}
        >
          {t('清空', 'Clear')}
        </button>
        <button disabled={won} aria-pressed={hint} onClick={() => show(!hint)}>
          <Lightbulb />
          {t('提示', 'Hint')}
        </button>
        <button
          disabled={!won}
          onClick={() => {
            set(0)
            show(false)
            change((index + 1) % 6)
          }}
        >
          {index === 5 ? t('再来一轮', 'Play again') : t('下一题', 'Next')}
          <ArrowRight />
        </button>
      </div>
      <div className="bit-meaning">
        <SlidersHorizontal />
        <div>
          <h3>{t('这就是二进制', 'That is binary')}</h3>
          <p>
            {t(
              '灯亮表示 1，灯灭表示 0。从右往左，每多走一位，分值就翻倍。',
              'On means 1 and off means 0. Each position to the left doubles the value.',
            )}{' '}
            {t('你现在的开关值是 ', 'The switches now read ')}
            <code>{value.toString(2).padStart(8, '0')}</code> = {value}
            {t('。', '.')}
          </p>
        </div>
      </div>
      <a href="./?view=learn">
        <ArrowLeft />
        {t('回到实验大厅', 'Back to playground')}
      </a>
    </section>
  )
}
function Lobby({ t }: { t: T }) {
  const [, rerender] = useState(0)
  useEffect(() => {
    const refresh = () => rerender((v) => v + 1)
    function sync(event: StorageEvent) {
      if (!event.key || event.key.startsWith(key)) refresh()
    }
    window.addEventListener('pageshow', refresh)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const total = completed('beacon') + completed('courier') + completed('crossing')
  const games = [
    {
      id: 'beacon',
      Art: BeaconArt,
      title: t('点亮灯塔', 'Beacon Circuit'),
      desc: t('接上逻辑门，试试什么条件能让灯亮起来。', 'Choose the gates that turn on a lighthouse.'),
      tag: t('组合逻辑', 'Logic gates'),
    },
    {
      id: 'courier',
      Art: CourierArt,
      title: t('时钟快递', 'Clock Courier'),
      desc: t('跟着时钟的上升沿，把包裹准时送到终点。', 'Move your data one clock edge at a time.'),
      tag: t('时序逻辑', 'Flip-flops'),
    },
    {
      id: 'crossing',
      Art: CrossingArt,
      title: t('萤火道口', 'Firefly Crossing'),
      desc: t('编排道口信号，让列车安全通过森林。', 'Control gates and lights for a night train.'),
      tag: t('有限状态机', 'State machines'),
    },
  ]
  const extras = [
    {
      Icon: Lightbulb,
      href: '?view=learn&game=bits',
      title: t('八盏小灯', 'Eight lights'),
      desc: completed('bits')
        ? t('已完成 ', 'Solved ') + completed('bits') + ' / 6'
        : t('拨动开关，拼出二进制', 'Make a binary number'),
    },
    {
      Icon: Music2,
      href: '?lab=pulse',
      title: t('节拍实验室', 'Beat lab'),
      desc: t('在工作台里编一段节奏', 'Make a beat in Studio'),
    },
    {
      Icon: Ship,
      href: '?view=explore',
      title: t('像素海湾', 'Pixel bay'),
      desc: t('控制昼夜，追踪一个像素', 'Trace a pixel through the day'),
    },
  ]
  return (
    <>
      <div className="learn-intro">
        <div>
          <h1>{t('电路游乐场', 'Circuit playground')}</h1>
          <p>
            {t(
              '不用先学代码。试一个开关，看看电路怎么回应。',
              'No code needed. Flip a switch and see how the circuit responds.',
            )}
          </p>
        </div>
        <div className="learn-progress">
          <span>
            {t('闯关进度', 'Progress')} <b>{total} / 16</b>
          </span>
          <progress value={total} max={16} />
        </div>
      </div>
      <div className="learn-games">
        {games.map(({ id, Art, title, desc, tag }) => (
          <a
            className={'learn-ticket ticket-' + id}
            data-testid={'game-' + id}
            key={id}
            href={'./?view=learn&game=' + id}
          >
            <div className="ticket-illustration">
              <Suspense fallback={null}>
                <Art />
              </Suspense>
            </div>
            <div className="ticket-info">
              <div>
                <small>{tag}</small>
                <span>
                  {completed(id)} / {levelCount(id)} {t('关', 'levels')}
                </span>
              </div>
              <h2>{title}</h2>
              <p>{desc}</p>
              <b>
                {completed(id) === levelCount(id)
                  ? t('再玩一次', 'Play again')
                  : completed(id) > 0
                    ? t('继续游戏', 'Continue')
                    : t('开始游戏', 'Start playing')}
                <ArrowRight />
              </b>
            </div>
          </a>
        ))}
      </div>
      <h2 className="learn-extra">{t('自由实验', 'Explore on your own')}</h2>
      <div className="learn-more">
        {extras.map(({ Icon, href, title, desc }, i) => (
          <a key={href} href={'./' + href}>
            <span>
              <Icon />
            </span>
            <div>
              <h3>{title}</h3>
              <p>{desc}</p>
            </div>
            {i === 1 ? <ArrowUpRight /> : <ChevronRight />}
          </a>
        ))}
      </div>
      <p className="learn-bottom">
        {t(
          '闯关游戏使用 Icarus Verilog 检查电路。通关后，可以把你的设计带到专业工作台。',
          'All three games verify circuits in Icarus Verilog. Open a solved design in Studio to explore its code and waveform.',
        )}
      </p>
    </>
  )
}
export default function Learn() {
  const lang = useLanguage(),
    { t } = lang
  const id = new URL(location.href).searchParams.get('game')
  const game = id === 'beacon' || id === 'courier' || id === 'bits' || id === 'crossing' ? id : undefined
  const [error, warn] = useState(false)
  const pending = useRef(false)
  useEffect(() => {
    document.title =
      (game === 'beacon'
        ? t('点亮灯塔', 'Beacon Circuit')
        : game === 'courier'
          ? t('时钟快递', 'Clock Courier')
          : game === 'crossing'
            ? t('萤火道口', 'Firefly Crossing')
            : game === 'bits'
              ? t('八盏小灯', 'Eight lights')
              : t('电路游乐场', 'Circuit playground')) + ' · WaveBoard'
  }, [t, game])
  function finish(level: number) {
    if (game && level >= 1 && level <= levelCount(game) && Number.isInteger(level)) {
      if (!put(key + game, String(Math.max(completed(game), level)))) warn(true)
    }
  }
  async function open(draft: Draft) {
    if (pending.current) return
    pending.current = true
    try {
      const all = await getProjects()
      let name = draft.name.slice(0, 60),
        n = 1
      while (all.some((p) => p.name === name)) name = draft.name.slice(0, 60) + ' (' + ++n + ')'
      const project = createProject({ ...draft, name })
      await saveProject(project)
      // Only this tab can resume the exact, just-generated copy automatically.
      try {
        sessionStorage.setItem('wb:from-game', JSON.stringify(project))
      } catch {
        /* manual run available */
      }
      location.assign('./?view=studio&resume=' + project.id + '&from=' + game)
    } catch {
      pending.current = false
      warn(true)
    }
  }
  const props = { t, finish, open }
  return (
    <div className="learning">
      <Mast {...lang} learn game={!!game} />
      <main className={game ? 'learn-game' : 'learn-home'}>
        {error && (
          <p role="alert">
            {t('浏览器存储不可用，请检查可用空间。', 'Check available browser storage.')}
          </p>
        )}
        <Suspense fallback={<p>{t('正在准备电路…', 'Preparing the circuit…')}</p>}>
          {game === 'beacon' ? (
            <Beacon {...props} />
          ) : game === 'courier' ? (
            <Courier {...props} />
          ) : game === 'crossing' ? (
            <Crossing {...props} />
          ) : game === 'bits' ? (
            <Bits t={t} />
          ) : (
            <Lobby t={t} />
          )}
        </Suspense>
      </main>
    </div>
  )
}
