import { useId } from 'react'
import type { Gate } from './logic.ts'

export function GateMark({ gate }: { gate: Gate }) {
  const curved = gate === 'OR' || gate === 'XOR'
  return (
    <svg
      className="bc-mark"
      viewBox="0 0 56 36"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {gate === 'WIRE' ? (
        <>
          <path d="M8 18H48" />
          <circle cx="6" cy="18" r="3" fill="white" />
          <circle cx="50" cy="18" r="3" fill="white" />
        </>
      ) : gate === 'NOT' ? (
        <>
          <path d="M2 18H11M44 18H54M11 4L37 18 11 32Z" />
          <circle cx="40.5" cy="18" r="3.7" />
        </>
      ) : (
        <>
          <path d={curved ? 'M2 10H17M2 26H17M45 18H54' : 'M2 10H12M2 26H12M44 18H54'} />
          <path
            d={curved ? 'M14 4Q23 18 14 32Q37 32 45 18Q37 4 14 4Z' : 'M12 4H29A15 14 0 0 1 29 32H12Z'}
          />
          {gate === 'XOR' && <path d="M9 4Q18 18 9 32" />}
        </>
      )}
    </svg>
  )
}

function Fir({ x, y, h }: { x: number; y: number; h: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${h / 30})`}
      d="M-1 0V-5H-8L-4-13H-6L-3-20H-4L0-30L4-20H3L6-13H4L8-5H1V0Z"
    />
  )
}

const stars = [
  [15, 41],
  [46, 17],
  [80, 26],
  [105, 48],
  [122, 17],
  [177, 25],
  [233, 54],
  [224, 16],
  [269, 34],
  [283, 62],
  [209, 84],
  [89, 97],
  [108, 68],
  [56, 81],
  [8, 109],
  [292, 17],
  [311, 95],
  [-33, 102],
  [-45, 60],
  [339, 45],
  [432, 65],
  [-103, 37],
  [364, 89],
  [-141, 98],
]

export function Lighthouse({
  on,
  night,
  fog,
  ship,
}: {
  on: boolean
  night: boolean
  fog: boolean
  ship: boolean
}) {
  const key = useId()
  const paint = (name: string) => `url(#${key}-${name})`
  return (
    <svg className="bc-harbor" viewBox="25 0 250 300" aria-hidden="true">
      <defs>
        <linearGradient id={key + '-sky'} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={night ? '#18406d' : '#76cdf4'} />
          <stop offset=".52" stopColor={night ? '#23658f' : '#aee9fc'} />
          <stop offset=".83" stopColor={night ? '#5c98b0' : '#ebf9fb'} />
          <stop offset="1" stopColor={night ? '#ffc085' : '#ffebc0'} />
        </linearGradient>
        <linearGradient id={key + '-sea'} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={night ? '#338ca7' : '#55c8d5'} />
          <stop offset="1" stopColor={night ? '#113958' : '#117b98'} />
        </linearGradient>
        <linearGradient id={key + '-ray'}>
          <stop stopColor="#ffe173" stopOpacity="0" />
          <stop offset=".65" stopColor="#ffe259" stopOpacity=".45" />
          <stop offset="1" stopColor="#fff4ad" />
        </linearGradient>
        <radialGradient id={key + '-glow'}>
          <stop stopColor="#fff8be" />
          <stop offset=".3" stopColor="#ffe179" stopOpacity=".86" />
          <stop offset="1" stopColor="#ffbe44" stopOpacity="0" />
        </radialGradient>
        <clipPath id={key + '-tower'}>
          <path d="M144 105H176L186 204H134Z" />
        </clipPath>
      </defs>
      <rect x="-600" width="1500" height="197" fill={paint('sky')} />
      {night ? (
        <g fill="#fff7d7">
          {stars.map(([x, y], i) => (
            <circle key={x} cx={x} cy={y} r={i % 4 === 2 ? 1.6 : 0.95} opacity={0.44 + (i % 4) * 0.17} />
          ))}
          <path d="M71 39A18 18 0 1 0 91 65A20 20 0 0 1 71 39" fill="#fff7d4" />
          <path d="M201 37l1.4 5.2 5.2 1.4-5.2 1.4-1.4 5.2-1.4-5.2-5.2-1.4 5.2-1.4zM46 84l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" />
        </g>
      ) : (
        <>
          <circle cx="79" cy="57" r="30" fill="#fff" opacity=".35" />
          <circle cx="79" cy="57" r="19" fill="#ffe697" />
        </>
      )}
      <g fill={night ? '#8ac6d9' : '#fff'} opacity={night ? 0.22 : 0.9}>
        <path d="M213 78q0-10 14-10a12 12 0 0 1 17-9c9-24 40-23 49 0q21-5 28 8 20-2 24 11Z" />
        <path d="M-69 127q5-13 26-11 3-11 17-9 8-25 37-20 11 2 16 14a16 16 0 0 1 22 11q16-4 24 5 15 0 20 10Z" />
        <path d="M277 138q5-9 18-8 4-12 24-8 7-21 32-14 13 3 16 16 20-4 24 6 19-1 20 8Z" />
      </g>
      <g stroke={night ? '#bfe7ed' : '#305573'} fill="none" strokeWidth="2" strokeLinecap="round">
        <path d="M221 100q6-3 11 4 4-10 13-10M245 113q5-1 8 4 2-7 8-8M59 143q5-1 8 4 2-7 8-8" />
      </g>
      <path
        d="M-500 172L-110 136-80 167-14 145 27 153 38 164 47 166 70 183 97 187 120 197H-500ZM186 195L224 167 266 155 285 140 293 141 328 123 374 144 430 165 700 144V197Z"
        fill={night ? '#3c7591' : '#81bfce'}
      />
      <path
        d="M-500 190L-120 169-42 151 18 170 33 182 54 185 62 198H-500ZM179 196L216 186 253 172 268 174 289 158 325 165 368 151 421 185 770 179V198Z"
        fill={night ? '#27516f' : '#4894ab'}
      />
      <rect x="-600" y="196" width="1500" height="107" fill={paint('sea')} />
      <g stroke="#c2f7fa" strokeLinecap="round" strokeWidth="2">
        {Array.from({ length: 54 }, (_, i) => (
          <path
            key={i}
            d={`M${((i * 131) % 670) - 196} ${199 + ((i * i * 29) % 97)}h${((i % 7) + 1) * 5}`}
            opacity={0.15 + (i % 4) * 0.12}
          />
        ))}
        <path
          d="M33 207H94M41 212H73M59 217H101M71 222H96M55 226H85M50 231H64M69 234h31M75 244h19M66 248h11"
          stroke={night ? '#ffdaa7' : '#fffdf6'}
          opacity=".7"
        />
      </g>
      <path
        d="M85 229L115 203 175 192 230 189 268 174 290 157 320 150 365 173 378 202 414 228Z"
        fill="#224361"
      />
      <g fill="#163a4c">
        <Fir x={237} y={194} h={55} />
        <Fir x={252} y={184} h={40} />
        <Fir x={265} y={187} h={56} />
        <Fir x={279} y={175} h={51} />
        <Fir x={322} y={164} h={34} />
        <Fir x={214} y={190} h={28} />
        <Fir x={115} y={199} h={25} />
      </g>
      <g fill="#367866">
        <Fir x={245} y={191} h={35} />
        <Fir x={274} y={184} h={41} />
        <Fir x={224} y={190} h={40} />
        <Fir x={125} y={201} h={29} />
      </g>
      {/* Keeper's cottage and the striped, tapered tower. */}
      <g stroke="#183952" strokeWidth="2" strokeLinejoin="round">
        <path d="M177 197V170H222V197Z" fill="#ffefd3" />
        <path d="M219 162V151H212V162" fill="#fff6e2" />
        <path d="M165 172L180 155H213L230 172Z" fill="#d9553d" />
        <path d="M177 184H205V196H177" fill="#e4c3a5" stroke="none" />
        <path d="M208 177H217V188H208Z M191 177H199V188H191Z" fill="#ffc460" />
        <path d="M144 105H176L186 204H134Z" fill="#fff6df" />
      </g>
      <g clipPath={paint('tower')}>
        <path d="M131 144L188 121V101L131 124ZM130 192L187 170V146L130 169Z" fill="#ed5942" />
        <path d="M162 101L168 206H195V101Z" fill="#335878" opacity=".24" />
        <path d="M132 110H185V121L133 116Z" fill="#284d6a" opacity=".25" />
        <path d="M153 203V184Q160 175 167 184V203ZM156 145a4 4 0 0 1 8 0v10h-8Z" fill="#1d3c56" />
        <path d="M157 186H163V192H157Z" fill="#ffd27a" />
      </g>
      <g stroke="#152f4a" strokeLinejoin="round">
        <path d="M160 68V35" strokeWidth="2.5" />
        <path d="M160 37Q170 34 185 41L160 48" fill="#ff785a" strokeWidth="1" />
        <path d="M140 74L158 55H162L181 74Z" fill="#fa6649" strokeWidth="2" />
        <path d="M137 73H183V77H137Z M137 104H183V110H137Z" fill="#153852" />
        <path d="M143 78H177V102H143Z" fill={on ? '#ffea81' : '#3382a4'} strokeWidth="3" />
        <path
          d="M154 78V102M166 78V102M130 106V96H190V106M133 105H187M136 96V105M184 96V105"
          fill="none"
          strokeWidth="2"
        />
      </g>
      <path
        d="M73 239L80 222 86 221 95 207 106 209 123 198 151 194 194 192 210 195 249 184 279 179 293 174 314 194 347 202 374 238 286 245 244 233 226 237 197 230 185 241 162 237 136 245Z"
        fill="#183950"
      />
      <path
        d="M95 210L123 198 151 194 194 192 210 195 249 184 279 179 292 173 330 190 283 190 266 196 248 194 214 205 187 200 138 207 114 206Z"
        fill={night ? '#408c7c' : '#64ae7d'}
      />
      <path
        d="M78 231L95 211 116 211 106 215 98 227 88 224ZM115 230L126 209 157 206 139 217 132 234 128 216ZM145 237L161 206 191 202 175 211 161 231 159 223ZM223 227L233 202 267 198 253 211 244 225 241 218ZM266 219L276 191 310 193 295 199Z"
        fill="#40637a"
      />
      <path d="M95 208l19 5 19-10 25-3 1-4-31 3-15 6ZM179 195l28 2 32-8-15 7-19 5Z" fill="#abc977" />
      <path
        d="M22 265l7-9 8 1 9-8 8 4 4 9 9 3ZM199 268l14-11 12 2 9-7 8 4 14 12ZM311 250l14-8 12 4 15 4Z"
        fill="#173855"
      />
      <g stroke="#9feae4" strokeWidth="2.6" strokeLinecap="round" fill="none">
        <path d="M50 240q32-4 63 4h43m5-4h20l13-6 15 1M71 248h40m16 1h15m54-7h17m35 2h38M13 265H60M192 269h65m-47 7h19M285 258h39" />
      </g>
      {ship && (
        <g className="bc-sail">
          <path d="M35 201H77L69 210H44Z" fill="#ba4327" stroke="#1c4054" strokeWidth="2" />
          <path d="M59 201V160" stroke="#264f61" strokeWidth="2.5" />
          <path d="M56 163L37 198H56Z" fill="#fff8df" />
          <path d="M62 170L74 198H62Z" fill="#ffd575" />
          <path d="M60 160L72 163 60 167Z" fill="#ff7449" />
          <path d="M27 211H78" stroke="#bcf5f1" strokeWidth="2" />
        </g>
      )}
      {fog && (
        <g fill="#eaf5f7" opacity=".56">
          <path d="M-500 131H123l27 8H-500ZM-500 163H44l23 4H-500ZM167 166l35-9H740v9ZM-500 188H78l59 7H-500ZM208 199l51-9H740v9Z" />
        </g>
      )}
      {on ? (
        <g className="bc-light">
          <path d="M160 83L-97 22V168L160 95Z" fill={paint('ray')} />
          <path
            d="M160 83L-97 22V168L160 95Z"
            fill={paint('ray')}
            transform="translate(320 0) scale(-1 1)"
          />
          <circle cx="160" cy="90" r="67" fill={paint('glow')} />
          <circle cx="160" cy="90" r="11" fill="#fffce4" />
          <path
            d="M143 246H176M131 253H160M143 260H188M147 267H167M126 275H175M134 283H160M161 287H182M140 296H171"
            stroke="#ffd874"
            strokeWidth="3"
            strokeLinecap="round"
            opacity=".8"
          />
        </g>
      ) : (
        <circle cx="160" cy="90" r="3.5" fill="#9bd7ef" />
      )}
    </svg>
  )
}
