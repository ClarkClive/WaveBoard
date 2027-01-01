// Assemble the portable release exclusively from Vite's public output and the
// launcher below. Source archives, ZIPs and local projects are never copied.
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'

const dist = realpathSync('dist')
const sources = 'https://clarkclive.github.io/WaveBoard/third-party/'
const files = {}
const read = (name) => {
  const path = join(dist, name)
  if (realpathSync(path) !== path || !lstatSync(path).isFile()) throw Error('Unexpected asset: ' + name)
  return readFileSync(path)
}
function include(name) {
  files['app/' + name] = read(name)
}

for (const path of [
  'THIRD-PARTY.txt',
  'waveboard.svg',
  'WaveBoard.html',
  'third-party/COPYING',
  'third-party/NOTICE',
  'third-party/build/Dockerfile',
  'third-party/build/build.sh',
  'third-party/build/dlshim.c',
])
  include(path)
for (const name of ['emscripten-LICENSE.txt', 'musl-COPYRIGHT.txt', 'SHA256SUMS.txt']) {
  if (existsSync(join(dist, 'third-party', name))) include('third-party/' + name)
}
for (const demo of ['clock', 'chaser', 'pwm', 'raster']) {
  for (const ext of ['v', 'vcd']) include('examples/' + demo + '.' + ext)
}

const candidates = readdirSync(join(dist, 'assets'), { withFileTypes: true })
  .filter((file) => file.isFile() && /^[\w.-]+-[\w-]{8}\.(?:js|css|wasm|woff2|v)$/.test(file.name))
  .map((file) => file.name)
  .sort()
// Follow the entry point's static and lazy chunk references. Stale assets
// from a previous build stay out even when their names look like Vite hashes.
const html = read('index.html').toString('utf8')
const assets = new Set()
function collect(text) {
  for (const asset of candidates) {
    if (assets.has(asset) || !text.includes(asset)) continue
    assets.add(asset)
    const name = 'assets/' + asset
    include(name)
    if (/\.(js|css)$/.test(asset)) collect(files['app/' + name].toString('utf8'))
  }
}
collect(html)
for (const name of ['ivl-', 'ivlpp-', 'vvp-', 'yosys.core-']) {
  if (![...assets].some((file) => file.startsWith(name) && file.endsWith('.wasm')))
    throw Error('Missing WebAssembly: ' + name)
}
if (!html.includes('<head>')) throw Error('Unexpected index.html format')
files['app/index.html'] = strToU8(
  html.replace('<head>', '<head>\n    <meta name="waveboard-portable" content="true">'),
)
const notices = read('third-party/index.html').toString('utf8')
files['app/third-party/index.html'] = strToU8(
  notices.replace(/href="([\w.-]+\.tar\.gz)"/g, 'href="' + sources + '$1"'),
)

files['files.json'] = strToU8(
  JSON.stringify(
    Object.keys(files)
      .map((path) => path.slice(4))
      .sort(),
    null,
    2,
  ),
)
files['start.mjs'] = readFileSync(new URL('./start.mjs', import.meta.url))
files['README.md'] = strToU8(
  [
    '# WaveBoard Studio · 离线工作台',
    '',
    '## 启动',
    '',
    '1. 准备 Node.js 24 和近期版本的 Chrome、Edge 或 Firefox。完整解压 ZIP。',
    '2. 在 start.mjs 所在文件夹打开终端，运行 `node start.mjs`。',
    '3. 在浏览器打开 [WaveBoard Studio](http://127.0.0.1:4178/)，保持终端开启。按 Ctrl+C 停止服务。',
    '',
    '无需 npm 安装或联网。Icarus Verilog 和 Yosys 已随包提供。模拟与综合在浏览器中运行。',
    '仅查看 VCD 时，也可直接打开 `app/WaveBoard.html`。',
    '',
    '工程保存在浏览器中。更换端口、浏览器或配置文件后，原工程不会自动出现。点击工程名 → 备份与迁移，导出 .wbbackup。它包含工程、快照和基准波形，未加密。请另存回归报告。',
    '端口被占用时，可运行 `node start.mjs 4180` 并打开终端显示的新地址。',
    '',
    '## Quick start',
    '',
    'Extract the entire archive. With Node.js 24 installed, open a terminal in this directory and run `node start.mjs`.',
    'Open [WaveBoard Studio](http://127.0.0.1:4178/) and keep the terminal open. Press Ctrl+C to stop.',
    'The server listens only on 127.0.0.1. Simulation and synthesis run locally. No npm install or network connection is required.',
    'If the port is taken, run `node start.mjs 4180` and follow the printed address.',
    'Browser projects are local to the browser profile and port. Open the project menu → Project backup to export an unencrypted .wbbackup with snapshots and saved reference traces. Save regression reports separately.',
    '',
    '## 许可与对应源码 · Licenses and corresponding source',
    '',
    '查看 [授权和版权声明](app/THIRD-PARTY.txt) 与 [工具信息](app/third-party/index.html)。',
    'The bundled components retain their respective licenses. The links below require a connection.',
    '',
    '- [对应源码与构建材料 · Corresponding source and build files](' + sources + ')',
    '- [WaveBoard repository](https://github.com/ClarkClive/WaveBoard)',
    '',
  ].join('\n'),
)

const zip = zipSync(files, { level: 6, mtime: new Date(2020, 0, 1) })
writeFileSync(join(dist, 'WaveBoard-Studio.zip'), zip)
console.log(
  'Portable studio ready: dist/WaveBoard-Studio.zip (' + (zip.length / 1048576).toFixed(1) + ' MiB)',
)
