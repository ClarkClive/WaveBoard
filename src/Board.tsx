import { memo } from 'react'
import { display, type Mode } from './model.ts'

const seq = (n: number) => Array.from({ length: n }, (_, i) => i)
const segments: Record<string, string> = {
  a: '5,0 29,0 32,3 28,7 6,7 2,3',
  b: '33,4 36,7 36,31 32,34 29,31 29,8',
  c: '32,36 36,39 36,63 33,66 29,62 29,39',
  d: '6,63 28,63 32,67 29,70 5,70 2,67',
  e: '3,36 7,39 7,62 3,66 0,63 0,39',
  f: '3,4 7,8 7,31 3,34 0,31 0,7',
  g: '4,35 8,31.5 28,31.5 32,35 28,38.5 8,38.5',
}

const BoardBase = memo(function BoardBase() {
  return (
    <>
      <defs>
        <linearGradient id="pcb" x2=".9" y2="1">
          <stop stopColor="#174840" />
          <stop offset=".48" stopColor="#113e35" />
          <stop offset="1" stopColor="#0d322c" />
        </linearGradient>
        <linearGradient id="metal" x2="0.32" y2="1">
          <stop stopColor="#f0f1da" />
          <stop offset=".42" stopColor="#a4aba1" />
          <stop offset=".74" stopColor="#68736d" />
          <stop offset="1" stopColor="#b9c0af" />
        </linearGradient>
        <linearGradient id="white" x2=".1" y2="1">
          <stop stopColor="#fbfff9" />
          <stop offset=".8" stopColor="#c9d4cc" />
          <stop offset="1" stopColor="#888f88" />
        </linearGradient>
        <linearGradient id="black" x2="0.45" y2="1">
          <stop stopColor="#343b3d" />
          <stop offset="1" stopColor="#141719" />
        </linearGradient>
        <radialGradient id="lens" cx=".37" cy=".24" r=".7">
          <stop stopColor="#6decaa" />
          <stop offset=".42" stopColor="#24dc78" />
          <stop offset=".92" stopColor="#0faf50" />
          <stop offset="1" stopColor="#7fffa2" />
        </radialGradient>
        <radialGradient id="glow">
          <stop stopColor="#43ff7b" stopOpacity=".66" />
          <stop offset="1" stopColor="#3aff6f" stopOpacity="0" />
        </radialGradient>
        <pattern id="grain" width="4" height="4" patternUnits="userSpaceOnUse">
          <circle r=".7" cx="2" cy="2" fill="#bbefc5" opacity=".06" />
        </pattern>
        <g id="via">
          <circle r="2.5" fill="#081d1a" stroke="#628373" strokeWidth="1.3" />
        </g>
        <g id="cap">
          <rect width="15" height="7" fill="url(#metal)" rx="1" />
          <rect x="3" width="9" height="7" fill="#222526" />
        </g>
        <g id="screw">
          <circle r="13.5" fill="#0b2926" stroke="#7eac99" strokeWidth=".9" />
          <circle r="11.3" fill="url(#metal)" />
          <circle r="7" fill="#080e10" stroke="#d8decb" strokeWidth="1.3" />
        </g>
      </defs>
      <rect x="1" y="4" width="898" height="342" rx="19" fill="#06201a" />
      <rect
        x="1"
        y="1"
        width="898"
        height="340"
        rx="18"
        fill="url(#pcb)"
        stroke="#386e5c"
        strokeWidth="2"
      />
      <rect width="900" height="340" rx="18" fill="url(#grain)" />
      <g fill="none" stroke="#73b99c" strokeWidth="1.45" opacity=".17">
        {seq(8).map((i) => (
          <g key={i}>
            <path
              d={
                'M' +
                (72 + i * 37) +
                ' 105v' +
                (37 + i * 6) +
                'l' +
                (28 - i * 2) +
                ' ' +
                (28 - i * 2) +
                'H' +
                (340 - i * 7) +
                'l' +
                (34 + i * 5) +
                ' -' +
                (34 + i * 5) +
                'H417'
              }
            />
            <path
              d={
                'M' +
                (72 + i * 37) +
                ' 250v' +
                (22 + i * 5) +
                'h' +
                (276 - i * 33) +
                'l' +
                (45 - i * 2) +
                ' -' +
                (45 - i * 2) +
                'V211'
              }
            />
            <path
              d={
                'M' +
                (406 + i * 9) +
                ' 138V' +
                (77 + i * 5) +
                'l' +
                (29 - i * 2) +
                ' -' +
                (29 - i * 2) +
                'H' +
                (705 + i * 13) +
                'l15 15v45'
              }
            />
            <path
              d={
                'M' +
                (414 + i * 9) +
                ' 214v' +
                (37 + i * 5) +
                'l' +
                (42 - i * 3) +
                ' ' +
                (42 - i * 3) +
                'h' +
                (289 - i * 3) +
                'l' +
                (70 - i * 5) +
                ' -' +
                (70 - i * 5) +
                'V114'
              }
            />
            <path
              d={
                'M484 ' +
                (146 + i * 7) +
                'h' +
                (16 + i * 5) +
                'l' +
                (19 + i * 2) +
                ' -' +
                (19 + i * 2) +
                'H650'
              }
            />
          </g>
        ))}
        <path d="M68 16h223l46 46v59l19 19h55M201 15l40 40h54l72 72h58M19 68v193l42 42h211M24 65v186l46 46h155M561 168l-24 24v37l45 45h236l56-56V62M824 295l55-55V60M377 324h81l29-29v-23l-19-19v-43" />
      </g>
      {[
        [28, 28],
        [872, 28],
        [28, 313],
        [872, 313],
      ].map(([x, y]) => (
        <use key={x + '-' + y} href="#screw" x={x} y={y} />
      ))}
      {seq(28).map((i) => (
        <use key={i} href="#via" x={48 + ((i * 83) % 810)} y={49 + ((i * 53) % 248)} />
      ))}
      <g fill="#d2e5d9">
        <path
          d="M59 34h6V23h6v18h6V23h6v11h6"
          fill="none"
          stroke="#d2e5d9"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x="97"
          y="39"
          fontFamily="Inter, sans-serif"
          fontWeight="700"
          letterSpacing="-.5"
          fontSize="21"
        >
          WaveBoard
        </text>
        <text x="229" y="38" opacity=".72" fontSize="14">
          WB-01
        </text>
        <text x="793" y="38" fontSize="15">
          PWR
        </text>
        <circle cx="833" cy="32" r="15" fill="url(#glow)" />
        <circle cx="833" cy="32" r="5" fill="#75ff99" />
      </g>
      {[18, 300].map((y) => (
        <g key={y} transform={'translate(344 ' + y + ')'}>
          <rect x="-3" y="-3" width="214" height="28" rx="3" fill="none" stroke="#a2c0ac" />
          <rect width="208" height="22" rx="2" fill="#0c1817" />
          {seq(38).map((i) => (
            <g
              key={i}
              transform={
                'translate(' + (6 + (i % 19) * 10.9) + ' ' + (6 + Math.floor(i / 19) * 10) + ')'
              }
            >
              <rect x="-4.4" y="-4.4" width="8.8" height="8.8" rx="1.5" fill="#293130" />
              <rect x="-2.2" y="-2.2" width="4.4" height="4.4" fill="#dab672" />
              <path d="M-2 2v-4h4" stroke="#ffdc91" fill="none" />
            </g>
          ))}
        </g>
      ))}
      <g transform="translate(449 171)">
        {[0, 90, 180, 270].map((angle) => (
          <g key={angle} transform={'rotate(' + angle + ')'}>
            {seq(24).map((i) => (
              <rect key={i} x={i * 4.4 - 52} y="-73" width="2.9" height="19" fill="url(#metal)" />
            ))}
          </g>
        ))}
        <rect x="-61" y="-59" width="124" height="124" rx="5" fill="#050d0e" opacity=".6" />
        <rect
          x="-61"
          y="-61"
          width="122"
          height="122"
          rx="5"
          fill="url(#black)"
          stroke="#0b1719"
          strokeWidth="2.5"
        />
        <rect x="-56" y="-56" width="112" height="112" rx="3" fill="#232a2c" stroke="#343c3d" />
        <circle cx="-47" cy="-47" r="4" fill="#0e181b" />
        <g textAnchor="middle" fill="#94a1a2">
          <path
            d="M-20-22h8v-12h8v23h8v-23h8v12h8"
            fill="none"
            stroke="#95a2a2"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <text y="14" letterSpacing="1.5" fontWeight="700" fontSize="22">
            FPGA
          </text>
          <text y="33" fontSize="12" opacity=".78">
            WB-01
          </text>
        </g>
      </g>
      {[365, 516].map((x) => (
        <g key={x}>
          {[72, 83, 258, 269].map((y) => (
            <use key={y} href="#cap" x={x} y={y} />
          ))}
        </g>
      ))}
      <g fill="#bed9c9" fontSize="12">
        <text x="312" y="35">
          J1
        </text>
        <text x="312" y="316">
          J2
        </text>
        <text x="377" y="103">
          U1
        </text>
        <text x="531" y="87">
          C2
        </text>
      </g>
    </>
  )
})

type Props = {
  led: string
  digits: string
  sw: string
  keyBits: string
  mode: Mode
  interact?: (port: 'key' | 'sw', bit: number) => void
}
export default function Board({ led, digits, sw, keyBits, mode, interact }: Props) {
  const segs = display(digits, mode)
  const unknown = (b: string) => b === 'x' || b === 'z'
  return (
    <svg
      viewBox="0 0 900 347"
      className="board"
      role={interact ? 'group' : 'img'}
      aria-label={'LED ' + led + ' / HEX ' + digits + ' / SW ' + sw + ' / KEY ' + keyBits}
      fontFamily="'JetBrains Mono',monospace"
    >
      <BoardBase />
      {seq(8).map((i) => {
        const n = 7 - i
        const l = led.at(-n - 1) ?? '',
          s = sw.at(-n - 1) ?? ''
        const lit = l === '1'
        return (
          <g key={i} transform={'translate(' + (73 + i * 37.5) + ' 0)'}>
            <title>{'LED' + n + ' = ' + (l || '—') + '   SW' + n + ' = ' + (s || '—')}</title>
            <use href="#cap" x="-7" y="65" />
            <rect
              x="-14"
              y="86"
              width="28"
              height="32"
              rx="3"
              fill="none"
              stroke="#a0c2aa"
              strokeWidth="1"
            />
            <rect x="-10" y="87" width="20" height="30" rx="2" fill="url(#metal)" />
            <rect x="-12" y="91" width="24" height="23" rx="4" fill="#071f19" />
            {lit && <circle cy="102" r="37" fill="url(#glow)" />}
            <rect
              x="-10.5"
              y="92.5"
              width="21"
              height="19"
              rx="4"
              fill={lit ? 'url(#lens)' : unknown(l) ? '#9a7033' : '#284037'}
              stroke={lit ? '#a7ffaf' : '#425b4e'}
            />
            <path
              d="M-6 96h12"
              stroke={lit ? '#bbffca' : '#567263'}
              opacity=".8"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <text y="139" fontSize="14" textAnchor="middle" fill="#d7ebde">
              {unknown(l) ? l.toUpperCase() : 'L' + n}
            </text>
            <rect
              x="-16.8"
              y="192"
              width="33.6"
              height="65"
              rx="3"
              fill="#101a19"
              stroke="#b1cbb9"
              strokeWidth="1.1"
            />
            <rect x="-14" y="194" width="28" height="60" rx="3" fill="url(#black)" />
            <rect x="-10.5" y="199" width="21" height="50" rx="1.5" stroke="#4b534e" fill="#090e10" />
            <rect x="-9" y="201" width="18" height="46" fill={s === '1' ? '#229d72' : '#0b1012'} />
            <g transform={'translate(0 ' + (unknown(s) ? 213 : s === '1' ? 200 : 225) + ')'}>
              <rect x="-11" y="2" width="22" height="24" fill="#050708" opacity=".6" rx="2" />
              <rect
                x="-11"
                width="22"
                height="23"
                fill={unknown(s) ? '#e2b365' : 'url(#white)'}
                rx="2.5"
              />
              {[7, 11, 15].map((y) => (
                <path key={y} d={'M-7 ' + y + 'h14'} stroke="#8e958e" strokeWidth="1.15" />
              ))}
            </g>
            <text y="278" fontSize="14" textAnchor="middle" fill="#d7ebde">
              {'S' + n}
            </text>
          </g>
        )
      })}
      <g transform="translate(562 60)">
        <rect
          x="-3"
          y="-3"
          width="293"
          height="112"
          rx="6"
          stroke="#aaceb8"
          strokeWidth="1.3"
          fill="#0b1514"
        />
        <rect y="3" width="287" height="104" rx="5" fill="#020405" />
        <rect width="287" height="103" rx="5" fill="#120f12" stroke="#393b3b" strokeWidth="2" />
        {segs.map((digit, i) => (
          <g
            key={i}
            transform={
              'translate(' + (13 + i * 42 + Math.floor(i / 2) * 8) + ' 17) skewX(-4) scale(.91 1)'
            }
          >
            {Object.entries(segments).map(([s, p]) => (
              <polygon
                key={s}
                points={p}
                fill={digit.includes(s) ? '#ff5946' : '#341c1b'}
                className={digit.includes(s) ? 'hot' : ''}
              />
            ))}
          </g>
        ))}
        {[97, 189].map((x) => (
          <g key={x} fill={mode === 'time' && digits ? '#ff6047' : '#341c1b'}>
            <circle cx={x} cy="38" r="3.3" />
            <circle cx={x} cy="66" r="3.3" />
          </g>
        ))}
      </g>
      {seq(4).map((i) => {
        const b = keyBits.at(i - 4) ?? ''
        return (
          <g key={i} transform={'translate(' + (596 + i * 73) + ' 225)'}>
            <title>{'KEY' + (3 - i) + ' = ' + (b || '—')}</title>
            <rect x="-28" y="-28" width="56" height="56" rx="5" fill="none" stroke="#abd0b6" />
            {[-14, 14].map((y) => (
              <rect key={y} x="-30" y={y - 4} width="60" height="8" fill="url(#metal)" />
            ))}
            <rect x="-24" y="-23" width="48" height="50" rx="5" fill="#0b1616" />
            <rect x="-23" y="-23" width="46" height="46" rx="4" fill="url(#metal)" stroke="#444b47" />
            {[-17, 17].map((x) =>
              [-17, 17].map((y) => <circle key={x + '/' + y} cx={x} cy={y} r="2.8" fill="#23302c" />),
            )}
            <circle r="17" cy="1" fill="#121814" />
            <circle
              r="15"
              cy={b === '1' ? 1 : -2}
              fill={b === '1' ? '#44d19e' : unknown(b) ? '#976934' : 'url(#black)'}
              stroke="#0d1214"
              strokeWidth="2"
            />
            <text textAnchor="middle" fontSize="14" y="53" fill="#d7ebde">
              {'KEY' + (3 - i)}
            </text>
          </g>
        )
      })}
      {interact && (
        <>
          {seq(8).map((i) => (
            <rect
              className="active-pin"
              role="button"
              tabIndex={0}
              aria-pressed={sw.at(i - 8) === '1'}
              aria-label={'SW' + (7 - i)}
              onClick={() => interact('sw', 7 - i)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  interact('sw', 7 - i)
                }
              }}
              key={i}
              x={56 + i * 37.5}
              y={188}
              width={34}
              height={93}
              rx={5}
            >
              <title>{'SW' + (7 - i)}</title>
            </rect>
          ))}
          {seq(4).map((i) => (
            <rect
              className="active-pin"
              role="button"
              tabIndex={0}
              aria-pressed={keyBits.at(i - 4) === '1'}
              aria-label={'KEY' + (3 - i)}
              onClick={() => interact('key', 3 - i)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  interact('key', 3 - i)
                }
              }}
              key={i}
              x={565 + i * 73}
              y={193}
              width={62}
              height={88}
              rx={6}
            >
              <title>{'KEY' + (3 - i)}</title>
            </rect>
          ))}
        </>
      )}
    </svg>
  )
}
