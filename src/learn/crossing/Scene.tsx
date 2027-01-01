import { useId } from 'react'
import './scene.css'

const sequence = (length: number) => Array.from({ length }, (_, i) => i)
function Pine({ x, y, s, fill }: { x: number; y: number; s: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill}>
      <path d="M-2 0v-13h-18l9-14h-6l11-19h-5L0-69l11 23H6l11 19h-6l9 14H2V0z" />
      <path
        d="M0-63v17l5-1-4 4v11l8-1-8 6v9l11-3-12 7V0h-2v-17l-4-5 4 1v-13l-6-5 7 2z"
        fill="#070d27"
        opacity=".27"
      />
    </g>
  )
}

function Cabin() {
  return (
    <g transform="translate(421 91)">
      <path d="M0 67V30h100v37z" fill="#3f3659" />
      <path d="M2 66V30h94v36z" fill="#974a56" />
      {sequence(7).map((i) => (
        <path key={i} d={`M2 ${33 + i * 5}h94`} stroke="#693a54" strokeWidth="1.5" />
      ))}
      <rect x="63" y="3" width="12" height="18" fill="#492e52" />
      <rect x="61" width="16" height="5" rx="1" fill="#b86e73" />
      <path d="M-8 36 8 12h75l22 24Z" fill="#302e59" />
      <path d="M-8 33 10 10h76l19 23Z" fill="#745475" />
      <path d="M10 11h76m-5 7H12m74 6H4m93 6H1" stroke="#99627a" strokeWidth="2" />
      <path d="M-8 34h113" stroke="#eb9666" strokeWidth="2" />
      <path d="M6 66V29L30 7l23 22v37" fill="#713855" />
      <path d="M0 31 29 4l29 27H48L29 14 10 31Z" fill="#30294e" />
      <path d="M-2 30 29 3l30 27" stroke="#ffae71" fill="none" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="29" cy="26" r="6" fill="#ffe29a" stroke="#462949" strokeWidth="2" />
      <path d="M29 21v5l4 1" fill="none" stroke="#553659" strokeWidth="1.4" />
      <rect x="18" y="36" width="22" height="30" rx="2" fill="#302540" />
      <rect x="21" y="38" width="16" height="23" fill="#ffc16e" />
      <path d="M29 38v27m-8-14h16" stroke="#653348" strokeWidth="2" />
      {[57, 78].map((x) => (
        <g key={x}>
          <rect
            x={x}
            y="41"
            width="14"
            height="15"
            rx="1"
            fill="#ffd982"
            stroke="#53324e"
            strokeWidth="2"
          />
          <path d={`M${x + 7} 41v16m-7-7h14`} stroke="#804457" strokeWidth="1.6" />
        </g>
      ))}
      <path d="M-6 65h108v4H-6z" fill="#251f40" />
    </g>
  )
}

function Engine({ glow }: { glow: string }) {
  return (
    <g>
      <rect x="-323" y="169" width="318" height="7" rx="3" fill="#1e2143" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${-117 - i * 125} 0)`}>
          <rect x="-5" y="142" width="13" height="25" fill="#1e2143" />
          <rect
            x="3"
            y="132"
            width="113"
            height="43"
            rx="5"
            fill="#f57453"
            stroke="#1f2044"
            strokeWidth="3"
          />
          <rect x="2" y="136" width="115" height="24" rx="2" fill="#233356" />
          <path d="M4 165h110" stroke="#ffdd8b" strokeWidth="4" />
          {sequence(6).map((j) => (
            <g key={j} transform={`translate(${8 + j * 18} 0)`}>
              <rect
                y="140"
                width="14"
                height="15"
                rx="2"
                fill={j === 1 && i === 0 ? '#5b789b' : '#ffdc8c'}
              />
              <rect y="140" width="14" height="4" fill="#ff9759" opacity=".64" />
              <path d="M2 152l8-8h3l-8 8Z" fill="white" opacity=".25" />
            </g>
          ))}
          {[22, 93].map((x) => (
            <g key={x}>
              <circle cx={x} cy="175" r="7.5" fill="#151b39" />
              <circle cx={x} cy="175" r="3.8" fill="#586287" />
            </g>
          ))}
        </g>
      ))}
      <path d="M0 139h22l10-17h42v47H0Z" fill="#efa957" />
      <path d="M0 166v-18h55v17z" fill="#d8654d" />
      <path d="M4 125h12v17H4zm-3-6h18v8H1z" fill="#182844" />
      <path d="M4 124h12" stroke="#e5a460" strokeWidth="2" />
      <path d="M22 132q0-6 6-6h12q5 0 5 6v8H22Z" fill="#28335b" stroke="#f4b256" strokeWidth="2" />
      <path d="M0 143q0-7 8-7h46v27H0Z" fill="#177180" stroke="#1e2248" strokeWidth="2.5" />
      <path d="M7 146h42m-40 9h40" stroke="#208a8d" strokeWidth="3" />
      <path d="M11 137v25m29-25v25" stroke="#ebad62" strokeWidth="3" />
      <path d="M48 118h43v48H48z" fill="#da6448" stroke="#212347" strokeWidth="3" />
      <path
        d="M43 120l6-8h39l9 8"
        fill="#137181"
        stroke="#242646"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M52 114h35" stroke="#5db2aa" strokeWidth="2" />
      <rect
        x="56"
        y="126"
        width="26"
        height="23"
        rx="4"
        fill="#ffe89a"
        stroke="#64334b"
        strokeWidth="3"
      />
      <path d="M69 125v25m-12-18h24" stroke="#864154" strokeWidth="2.7" />
      <path d="M50 155h39" stroke="#ffd383" strokeWidth="2" />
      <path d="M94 166H-9l-6 8H95Z" fill="#26304d" stroke="#161f39" strokeWidth="3" />
      <path d="M-5 163h97" stroke="#f6b055" strokeWidth="3" />
      {[14, 39, 68].map((x, i) => (
        <g key={x} transform={`translate(${x} 171)`}>
          <circle r={i === 2 ? 12 : 10} fill="#25375a" stroke="#171e41" strokeWidth="2.4" />
          <circle r={i === 2 ? 8 : 6} fill="#863d4e" stroke="#f19762" strokeWidth="2" />
          <circle r="3" fill="#ffcd7a" />
        </g>
      ))}
      <path d="M15 173h53" stroke="#e3c195" strokeWidth="3" strokeLinecap="round" />
      <path d="M86 143h10v12H86z" fill="#462841" />
      <path d="M95 145l94-25v63l-94-31z" fill="#ffea9c" opacity=".13" />
      <circle cx="95" cy="149" r="31" fill={glow} />
      <circle cx="95" cy="149" r="5" fill="#fff7bb" />
      {[0, 1, 2, 3, 4].map((i) => (
        <circle
          key={i}
          cx={9 - i * 9 - i * i * 3}
          cy={109 - i * 9}
          r={4 + i * 1.7}
          fill="#dacbe2"
          opacity={0.56 - i * 0.096}
        />
      ))}
    </g>
  )
}

function Fox() {
  return (
    <g transform="translate(456 235)" strokeLinejoin="round">
      <path d="M-6 9q-35 10-47-17 23-9 42 5" fill="#e27046" />
      <path d="M-53-8q5 14 18 16l-5-7 5-4-9 1 4-8z" fill="#ffe9bb" />
      <ellipse cx="-3" cy="0" rx="14" ry="15" fill="#e46741" />
      <ellipse cx="3" cy="1" rx="6" ry="11" fill="#ffe8c1" />
      <path d="M-6-9v19M5-6v16" stroke="#b84235" strokeWidth="4" />
      <path d="M-5 11h-3m14 0H4" stroke="#36213a" strokeWidth="4" strokeLinecap="round" />
      <path d="M-11-13l-5-24 11 8h9l10-8 2 23-6 6-8 3z" fill="#f38950" />
      <path d="M-13-33l5 5-4 1zm25 0-5 5 6 2z" fill="#784159" />
      <path d="M-12-19q11 0 14 6 6-7 14-7l-1 7Q4-2-4-9z" fill="#ffe3b0" />
      <path d="M-5-21v2m14-2v2m-8 4h2" stroke="#272043" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M-11-10q7 4 18 4l-2 5-17-5z" fill="#329991" />
    </g>
  )
}

type SceneProps = { down?: boolean; lamp?: boolean; front?: number; preview?: boolean }
export function CrossingArt({
  down = true,
  lamp = true,
  front = 335,
  preview = false,
}: SceneProps = {}) {
  const id = useId()
  const url = (name: string) => 'url(#' + id + name + ')'
  const glow = url('halo')
  const light = lamp ? '#ff6941' : '#6af4c8'
  return (
    <svg
      viewBox="0 0 560 274"
      preserveAspectRatio="xMidYMid slice"
      className={preview ? 'cr-art' : 'entry-art crossing-art cr-art'}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id + 'sky'} x2="0" y2="1">
          <stop stopColor="#182451" />
          <stop offset=".35" stopColor="#4a5796" />
          <stop offset=".64" stopColor="#c5819b" />
          <stop offset="1" stopColor="#ffbf8a" />
        </linearGradient>
        <radialGradient id={id + 'halo'}>
          <stop stopColor="#ffe48b" stopOpacity=".9" />
          <stop offset=".26" stopColor="#fdd87f" stopOpacity=".46" />
          <stop offset="1" stopColor="#efac67" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + 'ground'} x2="0" y2="1">
          <stop stopColor="#315171" />
          <stop offset="1" stopColor="#111d3e" />
        </linearGradient>
      </defs>
      <rect width="560" height="274" fill={url('sky')} />
      {sequence(51).map((i) => (
        <circle
          key={i}
          cx={(i * 149 + 21) % 560}
          cy={8 + ((i * i * 11 + i * 37) % 99)}
          r={i % 3 === 1 ? 1 : 0.65}
          fill="#ffefd2"
          opacity={i % 3 === 0 ? 0.52 : 0.84}
        />
      ))}
      <path
        d="M74 33l2.3 6L83 41l-6.7 2-2.3 6-2-6-6-2 6-2zM288 66l1.7 4L294 72l-4.3 1-1.7 4-1.5-4-4.5-1 4.5-2zM490 47l1.4 3.6 3.6 1.4-3.6 1.4L490 57l-1.5-3.6L485 52l3.5-1.4z"
        fill="#fff5c5"
      />
      <circle cx="388" cy="60" r="86" fill={glow} opacity=".74" />
      <circle cx="388" cy="60" r="37" fill="#ffda9c" opacity=".12" />
      <circle cx="388" cy="60" r="31" fill="#fff4bf" />
      <path
        d="M324 81q7-4 20-4 8-12 22-1 18-4 25 5zm81-37q10-4 20-3 11-13 26-1 12-1 21 4zm-253 7q7-5 20-4 8-10 20-1 12-2 19 5z"
        fill="#e8b5b2"
        opacity=".68"
      />
      <path
        d="M0 117 42 94l30 8 65-26 37 23 34-12 52 29 87-22 26-1 30 7 40-24 57 21 60-25v96H0Z"
        fill="#696096"
      />
      <path d="M0 127q61-48 122-12t137 5Q316 89 351 106t85 0q78-34 124-9v76H0Z" fill="#404d80" />
      <path d="M100 172l23-45 63-6 31 5 94-3 106 6 35 38z" fill="#7d77a2" />
      <path
        d="M173 135h111m6-7h-30m56 11h55m-86 6h41m-159 10h40"
        stroke="#ffc5a2"
        strokeWidth="1.6"
        opacity=".66"
        strokeLinecap="round"
      />
      {sequence(40).map((i) => (
        <Pine
          key={i}
          x={i * 15 - 6}
          y={130 + (i % 4) * 6}
          s={0.26 + ((i * 47) % 9) / 23}
          fill="#334573"
        />
      ))}
      <path d="M0 142Q48 104 132 125L195 142 276 147 341 141l84-26 135-19v76H0Z" fill="#243966" />
      {[
        [0, 1.9],
        [23, 1.31],
        [49, 1.74],
        [76, 0.86],
        [103, 1.18],
        [133, 0.69],
        [165, 0.9],
        [194, 0.48],
        [358, 0.63],
        [382, 1.1],
        [412, 0.84],
        [523, 1.25],
        [545, 1.62],
        [567, 1.1],
      ].map(([x, s]) => (
        <Pine key={x} x={x} y={162} s={s} fill={x % 2 ? '#192f50' : '#1b3550'} />
      ))}
      <Cabin />
      <path d="M0 166q51-26 170-12l97 7 141-14 152 8v119H0Z" fill={url('ground')} />
      <path d="M283 162h65l132 112H185Z" fill="#565478" />
      <path d="M282 164 190 274m158-110 127 110" stroke="#8c80a0" strokeWidth="4" />
      <path d="M314 165l24 110" stroke="#ffd493" strokeWidth="4" strokeDasharray="12 9" opacity=".68" />
      <path d="M0 190h560" stroke="#111d3e" strokeWidth="21" />
      <path d="M0 191h560" stroke="#3a395a" strokeDasharray="15 6" strokeWidth="21" />
      <path d="M0 182h560m-560 12h560" stroke="#8889a5" strokeWidth="3" />
      <path d="M265 184h109l9 9H258Z" fill="#6b6582" />
      <g className="cr-train" style={{ transform: `translateX(${front - 95}px)` }}>
        <Engine glow={glow} />
      </g>
      <path d="M0 216q77-14 205 2l-47 56H0Zm560-22q-92-1-155 20l76 60h79z" fill="#133849" />
      <path d="M0 221q116-20 187 8l-26 45H0Zm560-8-138 12 64 49h74Z" fill="#0c293f" />
      <ellipse cx="458" cy="247" rx="48" ry="5" fill="#101d37" />
      <Fox />
      <g transform="translate(205 218)">
        <path d="M-16 13h31l8 5h-43z" fill="#161d37" />
        <rect x="-5" y="-85" width="10" height="93" fill="#d7d0ca" />
        <path d="M-5-47l10 7v13l-10-7zm0-23 10 6v13l-10-7z" fill="#65344b" />
        <path d="M-22-101l43 27m-43 0 43-27" stroke="#192342" strokeWidth="12" />
        <path d="M-22-101l43 27m-43 0 43-27" stroke="#ffe6c2" strokeWidth="8" />
        <path d="M-21-100l9 6m32 19-9-6m9-19-9 6m-32 19 9-6" stroke="#e05240" strokeWidth="8" />
        <rect
          x="-27"
          y="-72"
          width="54"
          height="26"
          rx="12"
          fill="#121f38"
          stroke="#797690"
          strokeWidth="2"
        />
        {[-13, 13].map((x) => (
          <g key={x} transform={`translate(${x} -59)`}>
            <circle r="17" fill={light} opacity=".16" />
            <circle r="8" fill={light} />
            <circle r="4" cy="-1" fill={lamp ? '#ffb779' : '#ceffab'} />
          </g>
        ))}
        <g className="cr-arm" style={{ transform: down ? 'rotate(0deg)' : 'rotate(-65deg)' }}>
          <rect
            x="-4"
            y="-5"
            width="196"
            height="11"
            rx="3"
            fill="#ffebc8"
            stroke="#1b223d"
            strokeWidth="2.5"
          />
          {sequence(7).map((i) => (
            <path key={i} d={`M${18 + i * 25} -4h13l-6 9h-13z`} fill="#f45642" />
          ))}
          <circle cx="187" r="7" fill="#9b3541" stroke="#ffd09b" strokeWidth="2" />
          <circle cx="187" r="4" fill={lamp ? '#ffdc78' : '#ef7758'} />
        </g>
        <rect
          x="-13"
          y="-13"
          width="26"
          height="29"
          rx="4"
          fill="#efad4a"
          stroke="#20223d"
          strokeWidth="3"
        />
        <circle r="6" fill="#402f4c" />
        <circle r="2.5" fill="#e2a04e" />
      </g>
      {sequence(12).map((i) => (
        <g key={i} transform={`translate(${i < 6 ? i * 31 : 419 + (i - 6) * 29} ${264 - (i % 3) * 8})`}>
          <path
            d="M-6 25q-1-24-14-39Q-4-11 0 6q-6-24 7-40Q5-18 9-4q5-17 20-20Q14-9 17 23z"
            fill={i % 2 ? '#205357' : '#1a414d'}
          />
        </g>
      ))}
      {sequence(19).map((i) => (
        <g key={i} className="cr-fly" style={{ animationDelay: -((i * 7) % 15) / 3 + 's' }}>
          <circle
            cx={(i * 137 + 51) % 554}
            cy={202 + ((i * 23) % 69)}
            r={i % 2 ? 10 : 16}
            fill={glow}
            opacity=".72"
          />
          <circle
            cx={(i * 137 + 51) % 554}
            cy={202 + ((i * 23) % 69)}
            r={i % 2 ? 1.5 : 2.6}
            fill="#e4ff8b"
          />
        </g>
      ))}
    </svg>
  )
}
