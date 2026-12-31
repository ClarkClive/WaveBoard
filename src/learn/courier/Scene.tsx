import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import type { T } from '../../model.ts'
import type { Frame } from './model.ts'

const ink = '#273b61'
const pale = '#f7faff'
const skyColors = [
  ['#bde6ff', '#fbf6dc', '#93c8bd', '#61b1a3'],
  ['#c0e9ef', '#fbf4cd', '#a4c9a5', '#72b1a1'],
  ['#d0e3ff', '#f4f9ff', '#a8c6d9', '#74aac4'],
  ['#ffcea8', '#fff6ca', '#b8b98c', '#89ada0'],
  ['#d4cffc', '#ffe5c1', '#aeafd4', '#888fc0'],
  ['#344880', '#8898d5', '#657db3', '#45619b'],
]

type Props = {
  t: T
  level: number
  count: number
  frame?: Frame
  tick: number
  input: string
  playing: boolean
  celebrate: boolean
}

function Cloud({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ') scale(' + scale + ')'}>
      <path fill="#fff" d="M-57 5Q-61-6-46-6C-47-22-28-31-16-24C-8-55 38-48 36-13Q58-19 59 5Z" />
      <path fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" d="M-69 5H68M-36 12H13" />
    </g>
  )
}

function Turbine({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'} stroke="#7297b4" strokeWidth="1.8">
      <path d="M-4 73L-1 0H1L4 73Z" fill="#edf8ff" />
      <g className="cc-rotor">
        {[0, 120, 240].map((angle) => (
          <path
            key={angle}
            transform={'rotate(' + angle + ')'}
            d="M0-1L-4-13L-1-45Q0-50 2-45L3-8Z"
            fill="#fff"
          />
        ))}
        <circle r="4.5" fill="#ffbe54" />
      </g>
    </g>
  )
}

function Landscape({ level, w, sky }: { level: number; w: number; sky: string }) {
  const night = level === 6
  const compact = w < 650
  const colors = skyColors[level - 1]
  return (
    <>
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={colors[0]} />
          <stop offset="1" stopColor={colors[1]} />
        </linearGradient>
      </defs>
      <rect width={w} height="232" fill={'url(#' + sky + ')'} />
      <g transform={'translate(' + (w - 150) + ' 50)'}>
        <circle r="42" fill="#fff6d1" opacity=".32" />
        <circle r="31" fill={night ? '#fff1be' : '#ffdc78'} stroke="#fff5d1" strokeWidth="3" />
        {night && <circle cx="11" cy="-9" r="26" fill="#586ca0" />}
      </g>
      {night &&
        Array.from({ length: 18 }, (_, i) => (
          <path
            key={i}
            transform={'translate(' + (18 + ((i * 173) % (w - 32))) + ' ' + (9 + ((i * 83) % 90)) + ')'}
            fill="white"
            d="M0-4L1-1L4 0L1 1L0 4L-1 1L-4 0L-1-1Z"
          />
        ))}
      <g opacity={night ? 0.17 : 0.78}>
        <Cloud x={49} y={50} scale={0.8} />
        <Cloud x={compact ? 190 : 266} y={83} scale={0.58} />
        <Cloud x={w - 55} y={80} scale={0.82} />
        <Cloud x={w * 0.58} y={42} scale={0.54} />
      </g>
      <path d={'M0 150Q85 60 197 134T400 135T660 120T940 155V232H0Z'} fill={colors[2]} />
      <g opacity={night ? 0.55 : 0.9}>
        <Turbine x={compact ? 143 : 233} y={99} s={0.91} />
        <Turbine x={w - 208} y={123} s={0.58} />
        {!night && (
          <path
            d="M288 35q5-2 9 4q2-6 8-6m4 12q4-2 7 2q1-4 6-5M69 65q6-1 8 4q2-6 8-6"
            fill="none"
            stroke="#6489aa"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
      </g>
      <g opacity={night ? 0.76 : 0.84}>
        {Array.from({ length: Math.ceil(w / 42) }, (_, i) => {
          const h = 27 + ((i * 67) % 57)
          return (
            <g key={i} transform={'translate(' + (42 * i - 7) + ' ' + (187 - h) + ')'}>
              <rect x="7" y="-6" width="17" height="9" fill={colors[3]} />
              <rect width="38" height={h} fill={night ? '#546999' : '#ecf6f6'} />
              <rect width="10" height={h} x="28" fill={colors[2]} />
              {[6, 16, 26].map((y) => (
                <path
                  key={y}
                  d={'M5 ' + y + 'h6m4 0h7'}
                  strokeWidth="4"
                  stroke={night ? '#ffdb84' : colors[2]}
                />
              ))}
            </g>
          )
        })}
      </g>
      <path d="M0 172Q64 117 122 151T265 153T450 143T620 156T900 139V213H0Z" fill={colors[3]} />
      <rect y="188" width={w} height="45" fill={night ? '#9ea7ca' : '#d2e1e9'} />
      <path d={'M0 188H' + w + 'M0 218H' + w} stroke={night ? '#6f83af' : '#adbfce'} strokeWidth="2" />
      <path d={'M0 211H' + w} stroke="#fff" opacity=".7" strokeWidth="3" strokeDasharray="28 22" />
    </>
  )
}

// All moving parts share the position of the rising edge being inspected.
function CourierBot({ happy }: { happy: boolean }) {
  return (
    <g stroke={ink} strokeLinejoin="round" strokeLinecap="round" strokeWidth="3.2">
      <ellipse cx="55" cy="144" rx="51" ry="6" opacity=".15" fill={ink} stroke="none" />
      <g fill="#475c85">
        <rect x="28" y="114" width="17" height="26" rx="7" />
        <rect x="67" y="114" width="17" height="26" rx="7" />
        <path d="M22 141V135Q22 130 30 130H43Q51 131 51 141ZM62 141V135Q62 130 70 130H83Q91 131 91 141Z" />
      </g>
      <g className="cc-bot">
        <path fill="#ef7547" d="M26 85L-4 79L0 88L-7 93L17 99L30 93Z" />
        <rect x="9" y="84" width="21" height="33" rx="8" fill="#ffbe42" />
        <path d="M29 82L21 112Q21 126 36 126H78Q90 126 87 112L81 79Z" fill={pale} />
        <path d="M41 97H68V115H41Z" fill="#5581dc" strokeWidth="2.3" />
        <path d="M43 100L54 108L66 100" fill="none" stroke="#fff" strokeWidth="2" />
        <path fill="#f86d43" d="M26 75Q51 83 81 77L84 88Q59 95 24 87Z" />
        <path fill="#8cd2e7" d="M27 95Q9 101 19 118Q25 125 33 117L36 105Z" />
        <g className="cc-claw">
          <path fill="#82c8e3" d="M82 93Q102 118 111 91L104 83Q98 93 90 88Z" />
          <path fill="#fff" d="M101 85Q93 74 101 67L107 76L117 73L118 64Q131 77 115 88L107 91Z" />
        </g>
        <path d="M25 30L22 12" fill="none" />
        <circle cx="21" cy="9" r="6" fill="#ff7c51" />
        <rect x="7" y="21" width="95" height="62" rx="26" fill={pale} />
        <rect x="2" y="44" width="16" height="25" rx="7" fill="#6cc5d6" />
        <rect x="24" y="35" width="73" height="38" rx="17" fill="#28395b" />
        <g stroke="#76f8eb" strokeWidth="5" fill="none" className="cc-eyes">
          {happy ? <path d="M40 55Q45 44 50 55M73 55Q78 44 83 55" /> : <path d="M46 49V56M77 49V56" />}
        </g>
        <path stroke="#f5fdff" strokeWidth="2.4" fill="none" d="M56 60Q61 66 67 60" />
        <path d="M7 37C11 9 47 6 69 13Q85 16 91 28H107Q114 28 110 36H65L53 32Z" fill="#636ce8" />
        <path d="M21 23Q35 14 53 17" fill="none" stroke="#abb9ff" strokeWidth="3" />
        <path d="M64 13L76 16L78 26L67 29L59 23Z" fill="#ffd461" strokeWidth="2.1" />
      </g>
    </g>
  )
}

export function Parcel({ small = false }: { small?: boolean }) {
  return (
    <g stroke={ink} strokeWidth="2.8" strokeLinejoin="round">
      <path d="M-31-49L-16-60H31L20-49Z" fill="#ffda74" />
      <path d="M20-49L31-60V-11L20-1Z" fill="#e88430" />
      <path d="M-31-49H20V-1H-31Z" fill="#ffb43b" />
      <path
        d="M-12-48L1-59H12L-1-48V-33L-6-36L-12-33Z"
        fill="#fff0b5"
        stroke="#aa6127"
        strokeWidth="1.4"
      />
      {!small && (
        <>
          <path d="M-25-43V-32M-25-26V-23" stroke="#ffdc7e" strokeWidth="3" strokeLinecap="round" />
          <rect x="-4" y="-20" width="18" height="13" rx="1" fill="white" strokeWidth="1.5" />
          <path d="M0-17V-10M4-17V-10M7-17V-10M10-17V-10" strokeWidth="1.35" />
          <path d="M-21-9V-20L-26-15M-21-20L-16-15" strokeWidth="2.6" fill="none" />
        </>
      )}
    </g>
  )
}

function Belt({ w, left }: { w: number; left: number }) {
  const length = w - left - 52
  return (
    <g transform={'translate(' + left + ' 173)'} stroke={ink} strokeWidth="3" strokeLinejoin="round">
      {[40, length / 2, length - 75].map((x) => (
        <path
          key={x}
          transform={'translate(' + x + ' 0)'}
          fill="#8094b7"
          d="M0 22H19V41H25V47H-5V41H0Z"
        />
      ))}
      <rect width={length} height="32" rx="16" fill="#374a6e" />
      <rect x="3" y="3" width={length - 6} height="25" rx="13" fill="#748ba9" strokeWidth="1.5" />
      <path stroke="#becfe0" strokeWidth="3.5" strokeLinecap="round" d={'M18 4H' + (length - 18)} />
      {Array.from({ length: Math.floor((length - 20) / 30) }, (_, i) => (
        <g key={i} transform={'translate(' + (18 + 30 * i) + ' 16)'}>
          <circle r="9.8" fill="#dce9ec" strokeWidth="2" />
          <g className="cc-wheel">
            <path d="M-6-2L6 2" stroke="#879cb2" strokeWidth="3" />
            <circle r="3.6" fill={ink} stroke="none" />
          </g>
        </g>
      ))}
      <path d={'M17 27H' + (length - 20)} stroke="#52698a" strokeWidth="4" strokeLinecap="round" />
    </g>
  )
}

function Terminal({ on }: { on: boolean }) {
  return (
    <g stroke={ink} strokeWidth="3" strokeLinejoin="round">
      <rect x="4" y="21" width="108" height="141" fill="#fff1cb" rx="6" />
      <path d="M95 24H112V157H95" fill="#e7ad72" />
      <path d="M45 2V-24" strokeLinecap="round" />
      <path d="M46-24H76L67-13L76-3H46Z" fill="#ec7046" />
      <path d="M-4 22L13 0H104L119 23V32H-4Z" fill="#fa8051" />
      <path d="M10 22L20 7H95" stroke="#ffa879" strokeWidth="4" fill="none" />
      <path d="M8 25H107" stroke="#b65342" strokeWidth="4" strokeDasharray="8 5" />
      <rect x="15" y="40" width="70" height="48" rx="8" fill={ink} />
      <text
        x="50"
        y="54"
        textAnchor="middle"
        fill="#b0d1ec"
        fontSize="12"
        fontWeight="750"
        stroke="none"
      >
        OUT
      </text>
      <text
        x="50"
        y="81"
        textAnchor="middle"
        fill={on ? '#ffdb75' : '#fff'}
        fontSize="27"
        fontWeight="800"
        stroke="none"
      >
        {on ? '1' : '0'}
      </text>
      <path d="M14 160V106Q14 98 24 98H76Q86 98 86 106V160Z" fill="#3c5675" />
      <path d="M19 104H81V116H19Z" stroke="none" fill="#8faac5" />
      <path d="M21 110H79" strokeWidth="2" />
      <path
        d="M21 125H79L50 146Z M21 125V153H79V125"
        fill="none"
        stroke={on ? '#ffdf86' : '#7a98b5'}
        strokeWidth="2.6"
      />
      <circle cx="102" cy="103" r="5" fill={on ? '#7afcbc' : '#ffab52'} strokeWidth="2" />
      <path d="M0 160H116V167H0Z" fill="#697b9c" />
    </g>
  )
}

function Station({ x, label, bit, small }: { x: number; label: string; bit: string; small: boolean }) {
  const on = bit === '1'
  return (
    <g transform={'translate(' + x + ' 0)'}>
      <path d="M0 69V97" stroke={ink} strokeWidth="2" strokeDasharray="4 5" opacity=".55" />
      <rect
        x={small ? -36 : -42}
        y="28"
        width={small ? 72 : 84}
        height="40"
        rx="14"
        fill="#fff"
        stroke={ink}
        strokeWidth="2.5"
      />
      <text x="-14" y="55" fontSize={small ? 20 : 21} fill={ink} textAnchor="middle" fontWeight="750">
        {label}
      </text>
      <circle cx={small ? 16 : 20} cy="48" r="14" fill={on ? '#ffc64c' : '#e3edf7'} />
      <text x={small ? 16 : 20} y="55" fontSize="20" fill={ink} textAnchor="middle" fontWeight="850">
        {bit}
      </text>
      <ellipse cy="169" rx="37" ry="5" fill="#1c435a" opacity=".19" />
      <rect
        x="-31"
        y="114"
        width="62"
        height="54"
        rx="7"
        fill="#fff"
        fillOpacity=".38"
        stroke="#fff"
        strokeDasharray="7 5"
        strokeWidth="3"
      />
      {!on && <path d="M-10 142H10" stroke={ink} strokeWidth="4" opacity=".32" strokeLinecap="round" />}
    </g>
  )
}

export function Scene({ t, level, count, frame, tick, input, playing, celebrate }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [compact, adapt] = useState(false)
  const id = useId()
  useEffect(() => {
    const node = ref.current!
    const resize = () => adapt(node.clientWidth < 585)
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const w = compact ? 530 : 840
  const left = compact ? 93 : 164
  const end = w - (compact ? 59 : 80)
  const gap = (end - left) / (count + 1)
  const positions = Array.from({ length: count + 1 }, (_, i) => left + gap * i)
  const after = frame?.after ?? '0'.repeat(count)
  const moving = frame?.enable && !frame.reset
  const word = input + after
  const title =
    t('传送带', 'Conveyor') +
    ' · D ' +
    input +
    ' · ' +
    after
      .split('')
      .map((s, i) => 'Q' + (i + 1) + ' ' + s)
      .join(' · ')
  return (
    <div
      className="cc-scene"
      ref={ref}
      data-playing={playing && moving}
      data-testid="courier-scene"
      data-stations={after}
    >
      <svg
        role="img"
        aria-label={title}
        viewBox={'0 0 ' + w + ' 232'}
        width={w}
        height="232"
        style={{ '--hop': gap + 'px' } as CSSProperties}
      >
        <Landscape level={level} w={w} sky={id} />
        <Belt w={w} left={compact ? 49 : 95} />
        {positions.map((x, i) => (
          <g key={i}>
            <Station x={x} label={i ? 'Q' + i : 'D'} bit={word[i]} small={compact} />
            {i < count && (
              <path
                d={
                  'M' +
                  (x + (compact ? 37 : 43)) +
                  ' 48H' +
                  (x + gap - (compact ? 39 : 46)) +
                  'm-6-5 6 5-6 5'
                }
                fill="none"
                stroke={level === 6 ? pale : ink}
                opacity=".8"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            )}
          </g>
        ))}
        <g key={tick + ':' + word + ':' + moving + ':' + frame?.reset}>
          {positions.map((x, i) => (
            <g key={i} transform={'translate(' + x + ' 171)'}>
              {word[i] === '1' && (
                <g className={!i ? (moving ? 'cc-reload' : '') : moving ? 'cc-move' : ''}>
                  <Parcel />
                </g>
              )}
              {!!i && frame?.reset && frame.before[i - 1] === '1' && (
                <g className="cc-clear">
                  <Parcel />
                </g>
              )}
              {!!i && frame && !frame.enable && !frame.reset && (
                <g transform="translate(0 -81)" fill={level === 6 ? pale : ink}>
                  <rect x="-8" width="6" height="14" rx="2" />
                  <rect x="2" width="6" height="14" rx="2" />
                </g>
              )}
            </g>
          ))}
          {moving && frame?.before.at(-1) === '1' && (
            <g transform={'translate(' + end + ' 171)'}>
              <g className="cc-move">
                <Parcel />
              </g>
            </g>
          )}
        </g>
        <g transform={compact ? 'translate(-5 96) scale(.72)' : 'translate(9 57) scale(1.03)'}>
          <CourierBot happy={celebrate} />
        </g>
        <g
          transform={
            'translate(' +
            (w - (compact ? 96 : 130)) +
            ' ' +
            (compact ? 78 : 48) +
            ') scale(' +
            (compact ? 0.78 : 1) +
            ')'
          }
        >
          <Terminal on={after.at(-1) === '1'} />
        </g>
        {celebrate &&
          Array.from({ length: 28 }, (_, i) => (
            <g
              key={i}
              transform={'translate(' + ((i + 0.5) * w) / 28 + ' ' + (-42 + ((i * 17) % 41)) + ')'}
            >
              <rect
                className="cc-spark"
                style={{ animationDelay: (i % 6) * 0.055 + 's' }}
                width="7"
                height="14"
                rx="2"
                fill={['#ff814a', '#45c6aa', '#585ce4', '#ffbe3a'][i % 4]}
              />
            </g>
          ))}
      </svg>
    </div>
  )
}
