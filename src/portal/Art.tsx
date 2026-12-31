// Hand drawn SVGs. The signal traces use the same projected coordinates as the package.
const pads = Array.from({ length: 15 }, (_, i) => -70 + 10 * i)
const points = Array.from({ length: 68 }, (_, i) => [(i * 193 + 37) % 560, (i * i * 59 + 13) % 245])
export function Silicon() {
  return (
    <svg
      className="entry-art silicon"
      viewBox="0 0 560 274"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="si-glow">
          <stop stopColor="#627cff" stopOpacity=".44" />
          <stop offset="1" stopColor="#3860eb" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="si-face" x1="0" y1="0" x2=".55" y2="1">
          <stop stopColor="#47598b" />
          <stop offset=".3" stopColor="#283865" />
          <stop offset="1" stopColor="#172342" />
        </linearGradient>
        <linearGradient id="si-edge">
          <stop stopColor="#7796f1" />
          <stop offset=".35" stopColor="#465eab" />
          <stop offset=".5" stopColor="#95bcff" />
          <stop offset=".51" stopColor="#40518a" />
          <stop offset="1" stopColor="#253666" />
        </linearGradient>
        <linearGradient id="si-metal">
          <stop stopColor="#a8ebff" />
          <stop offset=".44" stopColor="#82a8ff" />
          <stop offset=".46" stopColor="#425591" />
          <stop offset="1" stopColor="#e1f9ff" />
        </linearGradient>
        <pattern id="si-mesh" width="13" height="13" patternUnits="userSpaceOnUse">
          <path d="M0 13V0H13" stroke="#8a9ee5" strokeWidth=".55" opacity=".42" />
        </pattern>
        <filter id="si-light" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>
      <ellipse cx="280" cy="146" rx="255" ry="146" fill="url(#si-glow)" />
      {points.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 5 === 0 ? 1.2 : 0.6} fill="#869ffe" opacity=".5" />
      ))}
      <g transform="matrix(.92 .51 -.92 .51 280 150)">
        {[0, 90, 180, 270].map((q) => (
          <g key={q} transform={'rotate(' + q + ')'}>
            {pads.map((y, i) => {
              const bend = 106 + Math.abs(i - 7) * 6
              const len = i % 3 === 0 ? 244 : 350
              const far = y + (i - 7) * 7
              const d = `M80 ${y}H${bend}L${bend + Math.abs(y - far)} ${far}H${len}`
              return (
                <g key={y}>
                  <path
                    d={d}
                    stroke={i % 4 === 0 ? '#547cfa' : '#405898'}
                    opacity={i % 4 === 0 ? 0.86 : 0.55}
                    strokeWidth={i % 4 === 0 ? 1.7 : 0.85}
                  />
                  <circle cx={bend} cy={y} r="1.7" fill="#89aaff" opacity=".7" />
                  <circle cx={len} cy={far} r="3.2" stroke="#6082e1" />
                  {i % 4 === 0 && (
                    <path
                      className="trace-dash"
                      pathLength="120"
                      strokeDasharray="9 111"
                      d={d}
                      stroke={i === 8 ? '#69ffdf' : '#81deff'}
                      strokeLinecap="round"
                      strokeWidth="2.25"
                      style={{ animationDelay: -(i + q * 0.02) * 0.35 + 's' }}
                    />
                  )}
                </g>
              )
            })}
            {pads.map((y) => (
              <path key={y} d={`M78 ${y}h16l4 4h6`} stroke="url(#si-metal)" strokeWidth="5" />
            ))}
          </g>
        ))}
        <rect
          x="-87"
          y="-87"
          height="174"
          width="174"
          rx="7"
          stroke="#93bfff"
          strokeWidth="6"
          filter="url(#si-light)"
        />
      </g>
      <path
        d="m118 124 162-90 162 90v23q0 4-6 7l-149 83q-7 4-14 0l-149-83q-6-3-6-7Z"
        fill="url(#si-edge)"
        stroke="#7296f8"
      />
      <path
        d="m119 136 154 86q7 4 14 0l154-86"
        stroke="#68eaff"
        strokeWidth="3"
        filter="url(#si-light)"
      />
      <path d="m119 136 154 86q7 4 14 0l154-86" stroke="#89eaff" strokeWidth="1.6" />
      <g transform="matrix(.92 .51 -.92 .51 280 124)">
        <rect
          x="-89"
          y="-89"
          width="178"
          height="178"
          rx="6"
          fill="url(#si-face)"
          stroke="#a1c9ff"
          strokeWidth="2"
        />
        <rect x="-83" y="-83" width="166" height="166" rx="5" stroke="#7089cd" />
        <rect x="-76" y="-76" width="152" height="152" rx="2" fill="url(#si-mesh)" />
        {[0, 90, 180, 270].map((q) => (
          <g key={q} transform={'rotate(' + q + ')'}>
            <path d="M65 62H74V33M74 12V0" stroke="#81eaff" strokeWidth="2.5" />
            {pads.map((y) => (
              <path key={y} d={'M81 ' + y + 'h5'} stroke="#a0b9ff" strokeWidth="2" />
            ))}
          </g>
        ))}
        <rect
          x="-51"
          y="-51"
          width="102"
          height="102"
          rx="14"
          fill="#19294e"
          stroke="#93adfd"
          strokeWidth="1"
        />
        <g strokeLinejoin="round" strokeLinecap="round" strokeWidth="7">
          <path d="M-36 4h12v-24h16v40H9v-40h16V4h11" stroke="#3baeff" filter="url(#si-light)" />
          <path d="M-36 4h12v-24h16v40H9v-40h16V4h11" stroke="#d9faff" />
        </g>
        <circle cx="-68" cy="68" r="4" fill="#7afbe5" />
      </g>
    </svg>
  )
}
function Cloud({ x, y, k = 1 }: { x: number; y: number; k?: number }) {
  return (
    <path
      d="M0 0a16 16 0 0 1 16-16 24 24 0 0 1 46-6 18 18 0 0 1 24 9A14 14 0 0 1 100 0Z"
      transform={`translate(${x} ${y})scale(${k})`}
      fill="#fff"
      opacity=".92"
    />
  )
}
export function BeaconArt() {
  return (
    <svg
      className="entry-art coast"
      viewBox="0 0 560 274"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="haze" x2="0" y2="1">
          <stop stopColor="#a6e2f8" />
          <stop offset="1" stopColor="#fff7d9" />
        </linearGradient>
        <linearGradient id="sea" x2="0" y2="1">
          <stop stopColor="#58c9cf" />
          <stop offset="1" stopColor="#e9f9f5" />
        </linearGradient>
        <linearGradient id="beam">
          <stop stopColor="#ffffc5" />
          <stop offset="1" stopColor="#fff5af" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="560" height="274" fill="url(#haze)" />
      <circle cx="409" cy="85" r="56" fill="#fffcda" opacity=".5" />
      <circle cx="409" cy="85" r="44" fill="#ffce61" />
      <g className="clouds">
        <Cloud x={-29} y={73} k={1.13} />
        <Cloud x={120} y={112} k={0.68} />
        <Cloud x={433} y={120} k={1.33} />
      </g>
      <path d="M0 151l66-23 30 1 29 20 33-6 52 28 165-4 32-25 47 3 51-11 55 16v61H0Z" fill="#7ecbd1" />
      <path d="M0 150l68 15 38-3 33 19 200-18 29 4 24-12 57 13 58-9 53-20v58H0Z" fill="#42abb6" />
      <path d="M0 178H560V274H0Z" fill="url(#sea)" />
      <g stroke="#ecfff3" strokeWidth="3" strokeLinecap="round" opacity=".84">
        {Array.from({ length: 28 }, (_, i) => (
          <path key={i} d={`M${(i * 139 + 19) % 560} ${181 + i * 2.7}h${10 + ((i * 13) % 33)}`} />
        ))}
      </g>
      <ellipse cx="275" cy="221" rx="165" ry="19" fill="#3198a9" opacity=".32" />
      <path
        d="M114 213l23-29 41-5 27-21 52-9 74 6 46 22 31 5 31 28-33 13-75 4-95-5-68 4Z"
        fill="#315873"
      />
      <path d="M114 213l23-29 41-5 27-21 54 13-33 19-14 17-44 19Z" fill="#56889a" />
      <path d="M219 214l40-34 59 12 25 26-68 9Z" fill="#47748c" />
      <path
        d="M140 184q20-15 40-13 25-34 58-25l53-12 42 10 29 18 43 15 11 12-29 8-39-5-61 5-43-3-20-8-44 7Z"
        fill="#26917b"
      />
      <path d="M157 179q24 1 44-19l43-14 46-15 37 12 35 19 30 14-46 5-56 7-72-10-28 9Z" fill="#aacd65" />
      {[173, 210, 357, 386].map((x, i) => (
        <g transform={`translate(${x} ${[169, 156, 162, 175][i]})scale(${i % 2 ? 0.83 : 1})`} key={x}>
          <path d="M0 11V-12" stroke="#285575" strokeWidth="5" />
          <path d="M0-39l-13 23h5l-11 18H18L8-16h5Z" fill="#267c6d" />
          <path d="M0-39v41h18L8-16h5Z" fill="#216467" />
        </g>
      ))}
      <g stroke="#1b485f" strokeWidth="3" strokeLinejoin="round">
        <path d="M247 168l11-83h49l11 83q-33 10-71 0Z" fill="#fffbeb" />
        <path d="m255 103-4 26h62l-4-26Z" fill="#ef664d" stroke="none" />
        <path d="m290 86 4 85 24-3-11-82Z" fill="#16304f" stroke="none" opacity=".14" />
        <path d="M273 172v-20a9 9 0 0 1 18 0v20" fill="#29526c" />
        <rect x="274" y="108" width="12" height="16" rx="4" fill="#ffe898" />
        <path d="M261 85V52h42v33Z" fill="#ffdc60" />
        <path d="M246 85v-13h73v13m-60-12v12m48-12v12" />
        <rect x="243" y="83" width="79" height="7" rx="3" fill="#224960" />
        <path d="M282 32V21" strokeLinecap="round" />
        <path d="m251 53 31-24 31 24Z" fill="#ff7458" />
        <path d="m282 31 13 20h13Z" stroke="none" fill="#cb4d49" />
      </g>
      <path d="M283 60 513 18v112L283 73Z" className="beacon-light" fill="url(#beam)" />
      <circle cx="283" cy="65" r="9" fill="#fffbd0" />
      <path d="M79 197h40l-10 10H88Z" fill="#2c5871" />
      <path d="M98 162v31H76Z" fill="#fff8e5" />
      <path d="M102 174v19h14Z" fill="#f2784e" />
      <g stroke="#245672" strokeWidth="2.7" strokeLinecap="round">
        <path d="M145 57q7-2 12 6 1-9 10-11M176 40q6-1 9 5 1-7 8-9M125 82q5-1 8 4 1-5 6-7" />
      </g>
      <g
        className="coast-signal"
        stroke="#f6fff8"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M162 245h41v-11h24v21h27v-21h24v11h35l12-12h31" />
        <circle cx="157" cy="245" r="4" />
        <circle cx="362" cy="233" r="4" />
      </g>
    </svg>
  )
}

export function CourierArt() {
  return (
    <svg
      className="entry-art courier-art"
      viewBox="0 0 560 274"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky5" x2="0" y2="1">
          <stop stopColor="#abbffa" />
          <stop offset="1" stopColor="#f9e8d7" />
        </linearGradient>
      </defs>
      <rect width="560" height="275" fill="url(#sky5)" />
      <circle cx="121" cy="94" r="47" fill="#fff1ad" />
      <g className="clouds">
        <Cloud x={-14} y={78} />
        <Cloud x={180} y={110} k={0.75} />
        <Cloud x={416} y={65} k={1.12} />
      </g>
      <path d="M0 172l75-48 29 18 50-48 106 83 63-34 57 12 82-53 98 59v67H0Z" fill="#94a2df" />
      <path d="M0 182q60-42 185-14l109 11 134-42 60 19 72-13v102H0Z" fill="#7e8bcb" />
      <path d="M0 198q130-67 335-9l115-32 110 20v97H0Z" fill="#4c628f" />
      <rect y="221" width="560" height="53" fill="#344669" />
      <path d="M0 219h560" stroke="#293c62" strokeWidth="13" />
      <path d="M0 214h560" stroke="#e9f3ff" strokeWidth="5" />
      <g className="rail-motion" strokeWidth="5" stroke="#202f56">
        <path strokeDasharray="24 20" d="M0 224h620" />
      </g>
      <g stroke="#192e52" strokeWidth="4" strokeLinejoin="round">
        <path d="M127 119h153v81H127Z" fill="#ff8f58" />
        <path d="M120 175h174v20H120Z" fill="#efdba4" />
        <path d="M138 119v-11H272v11" fill="#ffbb5d" />
        <rect x="150" y="131" width="106" height="31" rx="7" fill="#253f66" />
        <path d="M158 149h21v-10h16v17h16v-17h15v10h21" stroke="#a4ffdb" strokeWidth="4" />
        <path d="M280 193V86h87l51 55 32 12v43H280Z" fill="#ffcf51" />
        <path d="m298 99 65 1 38 43H298Z" fill="#34709e" />
        <path d="M320 101h18l-22 40h-14Z" stroke="none" fill="#8fc9e8" />
        <path d="M348 100v42" />
        <path d="M270 85v-9h99l13 10Z" fill="#fe9d38" />
        <path d="M388 175h66v21h-66Z" fill="#ef704a" />
        <path d="M119 192H454V202H119Z" fill="#414a76" />
        <rect x="301" y="154" width="17" height="4" rx="2" fill="#233453" />
        {[159, 247, 326, 410].map((x) => (
          <g key={x}>
            <circle cx={x} cy="194" r="18" fill="#142845" />
            <circle cx={x} cy="194" r="9" fill="#b9c8d9" />
          </g>
        ))}
      </g>
      <path
        d="M457 159h52M466 170h27M67 142h40M83 154h25"
        stroke="#fdf5e2"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="221" cy="54" r="30" stroke="#263c72" strokeWidth="4" fill="#fff" />
      <path d="M221 34v20l15 8" stroke="#263c72" strokeWidth="5" strokeLinecap="round" />
      <circle cx="221" cy="54" r="4" fill="#ff754c" />
    </svg>
  )
}
