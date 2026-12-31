import type { Review } from './bundle.ts'
import { valueAt, type Signal } from '../vcd.ts'
const esc = (s: unknown) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
function draw(s: Signal, row: number, end: number) {
  const top = 26 + row * 36,
    left = 170,
    span = 740
  const y = (v: string) => (v === '1' ? top : v === '0' ? top + 18 : top + 9)
  let d = 'M' + left + ' ' + y(valueAt(s, 0))
  for (const c of s.changes) {
    const x = left + Math.round((span * c.time) / Math.max(end, 1))
    d += ' H' + x + ' V' + y(c.value)
  }
  return `<text x="12" y="${top + 13}">${esc(s.id.slice(0, 21))}</text><path d="${d}H910" fill="none" stroke="#18806f" stroke-width="1.6"/>`
}
// Self-contained, inert HTML. Never interpolate user text into a script,
// URL, style declaration or SVG path. Only scalar signals are charted.
export function reportHtml({ project: p, trace, info, sourceHash, checks }: Review, english: boolean) {
  const t = (z: string, e: string) => (english ? e : z)
  const pass = checks.filter((c) => c.passed).length
  const failed = checks.length - pass
  const taken = new Set<string>()
  const wires = trace.signals
    .filter((s) => {
      if (s.width !== 1 || !s.changes.length || s.changes.length > 420 || taken.has(s.name)) return false
      taken.add(s.name)
      return true
    })
    .slice(0, 6)
  const kinds = {
    value: t('定点值', 'Value'),
    known: t('已知', 'Known'),
    count: t('变化次数', 'Changes'),
    stable: t('稳定', 'Stable'),
  }
  const svg = wires.length
    ? `<h2>${t('单比特信号概览', 'Selected scalar signals')}</h2>
 <svg viewBox="0 0 930 ${wires.length * 36 + 42}" xmlns="http://www.w3.org/2000/svg">
 <text x="170" y="14">0</text><text x="910" text-anchor="end" y="14">${trace.end} × ${esc(trace.timescale)}</text>
 ${Array.from({ length: 9 }, (_, i) => `<path stroke="#e1e8ec" d="M${170 + i * 92.5} 20v${wires.length * 36}"/>`).join('')}
 ${wires.map((s, i) => draw(s, i, trace.end)).join('')}</svg>
 <p>${t('每行顶部为 1，底部为 0，中间表示 X 或 Z。窄脉冲可能重叠，精确时间请查看 trace.vcd。', 'High is 1, low is 0, the middle is X or Z. Narrow pulses can overlap. Inspect trace.vcd for exact timing.')}</p>`
    : ''
  const rows = checks
    .map(
      ({ check: c, passed, reason, actual, time }) => `<tr>
 <td class="${passed ? 'ok' : 'bad'}">${passed ? 'PASS' : esc(reason)}</td><td>${esc(c.signal)}</td>
 <td>${kinds[c.kind]}</td><td>${c.at}${c.kind === 'value' ? '' : ' – ' + c.until}</td>
 <td>${esc(c.expected || '—')}</td><td>${esc(actual)}</td><td>${passed ? '—' : time}</td></tr>`,
    )
    .join('')
  return `<!doctype html><html lang="${english ? 'en' : 'zh-CN'}"><head><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>WaveBoard · ${esc(p.name)}</title><style>
 body{font:14px/1.6 system-ui,sans-serif;margin:0 auto;padding:5vw;max-width:980px;color:#172536;background:#fff}
 header,section{display:flex;justify-content:space-between;align-items:center;gap:1.5em;flex-wrap:wrap}
 header{padding-bottom:12px;border-bottom:2px solid #18806f;color:#166958}
 h1{margin:20px 0 5px;font-size:30px}h2{font-size:17px;margin:32px 0 12px}
 section{padding:18px;background:#eef5f6;border-radius:10px}b{font-size:18px}small,p{color:#576678}small{font-size:12px;display:block}
 code,table,svg,pre{font:12px/1.55 ui-monospace,Consolas,monospace}
 h1,code,td,pre{overflow-wrap:anywhere}pre{white-space:pre-wrap;background:#f3f5f7;padding:12px}
 table{border-collapse:collapse;width:100%;text-align:left}tr{border-bottom:1px solid #dfe6eb;break-inside:avoid}
 td,th{padding:9px 6px}th{background:#f3f5f7}.ok{color:#00745c}.bad{color:#ac3a2d}svg{width:100%;height:auto;fill:#243043}
 @media print{body{padding:0}h2{break-after:avoid}svg{break-inside:avoid}}@media(max-width:620px){table{min-width:610px}article{overflow-x:auto}}
 </style></head><body><header><b>WaveBoard</b> ${t('波形验证报告', 'Waveform verification')} · ${esc(info.time)}</header>
 <h1>${esc(p.name)}</h1><p>Icarus Verilog 12 · -g2012 · ${esc(p.top)} / ${esc(p.bench)} · ${Number(info.elapsed)} ms</p>
 <section><div><small>${t('检查通过', 'Checks passed')}</small><b class="${failed ? 'bad' : checks.length ? 'ok' : ''}">${checks.length ? pass + ' / ' + checks.length : '—'}</b></div>
 <div><small>${t('记录时长', 'Duration')}</small><b>${trace.end} × ${esc(trace.timescale)}</b></div>
 <div><small>${t('信号数', 'Signals')}</small><b>${trace.signals.length}</b></div><div><small>${t('激励事件', 'Stimuli')}</small><b>${p.stimulus.length}</b></div></section>
 ${svg}<h2>${t('波形检查', 'Trace checks')} · ${esc(trace.timescale)}</h2>
 ${checks.length ? `<article><table><thead><tr>${[t('结果', 'Status'), t('信号', 'Signal'), t('条件', 'Kind'), t('区间', 'Ticks'), t('期望', 'Expected'), t('实际', 'Actual'), t('定位', 'Inspect')].map((s) => '<th>' + s + '</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></article>` : t('未配置检查。', 'No checks configured.')}
 <p>${t('结论仅覆盖这份 VCD 和表中条件。批量测试、挑战评分、综合与形式验证需另行检查。', 'Only the recorded VCD and listed checks are evaluated. Vector suites, challenges, synthesis and formal proofs are separate.')}</p>
 <h2>${t('源码文件', 'Source files')}</h2><pre>${p.files.map((f) => esc(f.role + '  ' + f.name)).join('\n')}</pre>
 <h2>${t('重现实验', 'Reproduce')}</h2>
 <p>${t('审阅 project.zip 中的设计后，在已安装依赖的 WaveBoard 源码目录执行以下命令，使用实际复现包文件名。', 'Review the design in project.zip first. From a WaveBoard checkout with dependencies installed, substitute the path to your review ZIP.')}</p>
 <pre>npm run wb -- replay review.zip</pre>
 <small>SHA-256 · project.zip</small><code>${esc(sourceHash)}</code></body></html>`
}
