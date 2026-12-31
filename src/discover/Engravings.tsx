/** Small illustrations for the three entry points. The simulator provides
 * the waveform and data after a project opens. */
const seq = [0x41, 0x10, 0x4, 0x12, 0x21, 0x08, 0x44, 0x12, 0x41, 0x10, 0xc, 0x12, 0x21, 0x8, 0x44, 0x2]
const colors = ['#fc896e', '#ffb968', '#fee094', '#7ee0c9', '#47c6cf', '#8c8bea', '#c19df7']
export function Engraving({ name }: { name: 'pulse' | 'cpu' | 'equiv' }) {
  return (
    <svg aria-hidden="true" className={'engrave ' + name} viewBox="0 0 320 116" fill="none">
      {name === 'pulse' ? (
        <g transform="translate(22,13)">
          {seq.map((value, i) => (
            <g key={i} transform={'translate(' + i * 17.4 + ',0)'}>
              {colors.map((color, j) => (
                <rect
                  key={j}
                  rx="2"
                  x="0"
                  y={j * 12.9}
                  width="14.4"
                  height="9.8"
                  fill={value & (1 << j) ? color : color + '23'}
                />
              ))}
            </g>
          ))}
          <rect rx="2" x="136" y="-6" width="1.7" height="98" fill="#fefaff" className="play-line" />
        </g>
      ) : name === 'cpu' ? (
        <g>
          {[1, -1].map((m) => (
            <g key={m} transform={'translate(160,58) scale(' + m + ',1)'} stroke="#5abda2">
              {[-3, -2, -1, 0, 1, 2, 3].map((j, i) => (
                <g key={j}>
                  <path
                    d={
                      'M39 ' +
                      j * 9 +
                      ' H' +
                      (58 + Math.abs(j) * 7) +
                      ' l' +
                      (14 + (i % 3) * 4) +
                      ' ' +
                      j * 6 +
                      ' H' +
                      (143 - (i % 3) * 15)
                    }
                    strokeOpacity=".58"
                    strokeWidth="1.3"
                  />
                  <circle cx={143 - (i % 3) * 15} cy={15 * j} r="2.6" fill="#83efcc" />
                  <path
                    d={'M32 ' + j * 9 + ' h12 M' + j * 9 + ' -33 v-11 M' + j * 9 + ' 33 v11'}
                    strokeWidth="4"
                    stroke="#8cc7b6"
                  />
                </g>
              ))}
            </g>
          ))}
          <rect
            x="124"
            y="22"
            width="72"
            height="72"
            rx="8"
            fill="#162826"
            stroke="#56bb9a"
            strokeWidth="2"
          />
          <rect x="130" y="28" width="60" height="60" rx="5" fill="#29443e" />
          <circle cx="138" cy="36" r="2.4" fill="#8ce9be" />
          <text fontSize="17" x="160" y="60" fill="#a8ffdf" textAnchor="middle" fontWeight="700">
            CPU
          </text>
          <text fontSize="9" x="160" y="74" fill="#7bdbc0" textAnchor="middle" letterSpacing="1">
            8 BIT
          </text>
        </g>
      ) : (
        <g transform="translate(0,2)" strokeLinecap="round">
          <g stroke="#a499ec" strokeWidth="1.8">
            <path d="M24 32H84 M24 80H84 M54 80V48H84 M42 32V64H84 M128 40H165L180 47H202 M128 72H165L180 63H202 M246 55H295" />
            <path d="M84 22 H108a18 18 0 0 1 0 36H84Z" fill="#2b2651" transform="translate(0,-2)" />
            <path d="M80 57 Q97 72 80 87 Q114 92 130 72 Q114 52 80 57Z" fill="#2b2651" />
            <path
              d="M195 34 Q217 55 195 76 Q232 80 250 55 Q233 30 195 34Z"
              fill="#473675"
              stroke="#dbbaff"
            />
            <path d="M188 34 Q210 55 188 76" stroke="#dbbaff" />
            {[32, 80].map((y) => (
              <circle key={y} cx="24" cy={y} r="4" fill="#cbb8ff" />
            ))}
            <circle cx="295" cy="55" r="5" stroke="#ffd183" fill="#ffd183" />
            <circle cx="54" cy="80" r="2.5" fill="#e8cfff" />
            <circle cx="42" cy="32" r="2.5" fill="#e8cfff" />
          </g>
          <text fill="#ffcc83" x="262" y="44" fontSize="12">
            1≠0
          </text>
        </g>
      )}
    </svg>
  )
}
