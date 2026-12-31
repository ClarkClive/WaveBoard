// Bundle the tested production output into a self-contained file:// app.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const read = (file) => readFileSync(join('.local/viewer', file), 'utf8')
const data = (file, mime) =>
  'data:' + mime + ';base64,' + readFileSync(join('.local/viewer', file)).toString('base64')
const embedded = { 'waveboard.svg': data('waveboard.svg', 'image/svg+xml') }
for (const file of readdirSync('dist/examples')) {
  if (!/\.(v|vcd)$/.test(file)) continue
  const path = 'examples/' + file
  embedded[path] = data(path, 'text/plain')
}

const licenses = [
  'react',
  'lucide-react',
  '@fontsource-variable/inter',
  '@fontsource-variable/jetbrains-mono',
]
const notices = licenses
  .map((pkg) => {
    const title = pkg === 'react' ? 'React, React DOM and Scheduler' : pkg
    return title + '\n\n' + readFileSync(join('node_modules', pkg, 'LICENSE'), 'utf8')
  })
  .join('\n\n')
writeFileSync('dist/THIRD-PARTY.txt', notices)

const built = read('viewer.html')
const js = /<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/
const css = /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/
const script = read(built.match(js)[1]).replace(/<\/script/gi, '<\\/script')
const style = read(built.match(css)[1]).replace(
  /url\(["']?\.\/([^'")]+\.woff2)["']?\)/g,
  (_, file) => 'url(' + data('assets/' + file, 'font/woff2') + ')',
)
if (style.includes('.woff2')) throw new Error('Unbundled font')
const html = built
  .replace(js, '')
  .replace(css, () => '<style>' + style + '</style>')
  .replace('./waveboard.svg', embedded['waveboard.svg'])
  .replace(
    '</body>',
    () =>
      '<script type="application/json" id="waveboard-assets">' +
      JSON.stringify(embedded) +
      '</script>\n' +
      '<script type="module">' +
      script +
      '</script>\n<!--\n' +
      notices.replaceAll('--', '—') +
      '\n-->\n</body>',
  )
writeFileSync('dist/WaveBoard.html', html)
console.log('Offline build ready: dist/WaveBoard.html')
