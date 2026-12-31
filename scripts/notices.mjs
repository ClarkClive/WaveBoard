// Local builds use the lockfile and installed packages only. Releases also
// publish corresponding source, verified and staged by sources.mjs.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(path, 'utf8')
const lock = JSON.parse(read('package-lock.json')).packages
const pkg = (name) => JSON.parse(read('node_modules/' + name + '/package.json'))
export const target = 'dist/third-party'

// These are the exact source revisions of the pinned toolchain. See
// docs/third-party.md for the provenance of each revision.
function archive(name, repo, rev, sha256) {
  return { name: name + '.tar.gz', url: `https://codeload.github.com/${repo}/tar.gz/${rev}`, sha256 }
}
const emscripten =
  'https://raw.githubusercontent.com/emscripten-core/emscripten/1092ec30a3fb1d46b1782ff1b4db5094d3d06ae5/'
export const artifacts = [
  archive(
    'iverilog-wasm-12.0.0-rc.1',
    'aimarket/iverilog-wasm',
    'ec503690990a3a3cb12ba74505a7a386279a2e9b',
    'e2cdefcfa24625cbc0985d03ae3083ab8c8cd843ba0a4e6405bd7901e1e8776a',
  ),
  archive(
    'iverilog-12.0',
    'steveicarus/iverilog',
    '4fd5291632232fbe1ba49b2c26bb6b2bf1c6c9cf',
    '690f02e6fd0e0c05e4768bcb65a2c7f1b64d20289344d1ad3ccfb69bae8bd55b',
  ),
  archive(
    'yowasp-yosys-0.50.857',
    'YoWASP/yosys',
    '8eb3167a5afebc6dfb16cfff6cddb9f5f0b14f50',
    '2edd7c1d76ebb8e1de782a0cab263fc9c34915a92096f8adab43a94e1ab4c7a0',
  ),
  archive(
    'yosys-0.50',
    'YosysHQ/yosys',
    'b5170e1394f602c607e75bdbb1a2b637118f2086',
    'af240ea2b612f0ce86df5afeca27800e39b5f127f7b45ab2b79f80412f353f89',
  ),
  archive(
    'yowasp-runtime-9.0.44',
    'YoWASP/runtime-js',
    '9185bfb3bf079a470d524a0079027ccf73f3e177',
    '66f3123e725be50b5667d62be650d7fd897b1cf422862e98c17c2be3489b2f65',
  ),
  archive(
    'elkjs-0.11.0',
    'kieler/elkjs',
    '37e798513db6e88b2e205b8239ed4e387d5f24d0',
    'c9d5c93e36ad985801a4a4e2b9fdd2e0cf3c1687231507fc1d0e6a81a131f29e',
  ),
  archive(
    'eclipse-elk-0.11.0',
    'eclipse-elk/elk',
    '54123e884b1ae743b453260f713b20c9bf5787f2',
    '0117f01ecca1378a2290b5eaa0264640fd9858f58a8ddfe2750dcedd1157b81b',
  ),
  {
    name: 'emscripten-LICENSE.txt',
    url: emscripten + 'LICENSE',
    sha256: '620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86',
  },
  {
    name: 'musl-COPYRIGHT.txt',
    url: emscripten + 'system/lib/libc/musl/COPYRIGHT',
    sha256: 'f9bc4423732350eb0b3f7ed7e91d530298476f8fec0c6c427a1c04ade22655af',
  },
]

// The YoWASP npm bundle embeds the runtime and omits both upstream ISC files.
// The corresponding repositories carry the following copyright notices.
const isc = `ISC License

YoWASP Yosys and @yowasp/runtime 9.0.44
Copyright (C) Catherine <whitequark@whitequark.org>

Yosys Open SYnthesis Suite 0.50
Copyright (C) 2012 - 2025  Claire Xenia Wolf <claire@yosyshq.com>

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`

function packageNotices() {
  const sections = []
  for (const [dir, meta] of Object.entries(lock)) {
    if (!dir || meta.dev) continue
    const { name, version, license } = JSON.parse(read(join(dir, 'package.json')))
    if (version !== meta.version) throw Error('Run npm ci to match the lockfile: ' + name)
    const texts = readdirSync(dir)
      .filter((path) => /^(LICENSE|COPYING|NOTICE)(\.(md|txt))?$/i.test(path))
      .map((path) => read(join(dir, path)))
    if (name === '@yowasp/yosys') texts.push(isc)
    if (name === 'elkjs') texts.unshift('Copyright (c) 2017, 2021 Kiel University and others.')
    if (!texts.length) throw Error('Missing notice for ' + name)
    sections.push([`${name} ${version} · ${license}`, ...texts].join('\n\n'))
  }
  return sections
}

export function writeNotices(release = false, revision = '') {
  if (
    pkg('iverilog-wasm').version !== '12.0.0-rc.1' ||
    pkg('elkjs').version !== '0.11.0' ||
    pkg('@yowasp/yosys').version !== '0.50.857' ||
    pkg('@yowasp/yosys').devDependencies['@yowasp/runtime'] !== '9.0.44'
  )
    throw Error('Update the third-party source pins for the current toolchain.')
  mkdirSync(join(target, 'build'), { recursive: true })
  const copies = ['COPYING', 'NOTICE', 'build/build.sh', 'build/Dockerfile', 'build/dlshim.c']
  for (const file of copies) copyFileSync('node_modules/iverilog-wasm/' + file, join(target, file))
  const app = 'https://github.com/ClarkClive/WaveBoard'
  const links = [
    ['WaveBoard', revision ? 'WaveBoard-source.tar.gz' : app],
    ...artifacts.map(({ name, url }) => [name, release ? name : url]),
    ...copies.map((file) => [file, file]),
    ...(release ? [['SHA256SUMS.txt', 'SHA256SUMS.txt']] : []),
  ]
  const details = [
    'WaveBoard ' + lock[''].version + ' · Source and third-party notices',
    app + (revision ? '/tree/' + revision : ''),
    'WaveBoard original code · MIT\n' + read('LICENSE'),
    'Icarus Verilog 12 and iverilog-wasm · GPL-2.0-or-later\n' +
      'The following NOTICE was supplied by the iverilog-wasm authors. Its written offer is theirs.\n' +
      'For the source archives, build scripts and static linking shim, open third-party/index.html.',
    ...artifacts.map((a) => a.name + '\n' + a.url),
    ...packageNotices(),
  ]
  if (release) {
    for (const { name } of artifacts.filter((a) => a.name.endsWith('.txt')))
      details.push(name + '\n' + read(join(target, name)))
  } else {
    const mit = read('LICENSE').split('Permission is hereby granted')[1]
    details.push(
      'Emscripten · Copyright (c) 2010-2014 Emscripten authors\n' +
        'Node.js · Copyright Joyent, Inc. and other Node contributors. All rights reserved.\n' +
        'musl libc · Copyright © 2005-2020 Rich Felker, et al.\n\nPermission is hereby granted' +
        mit,
    )
  }
  writeFileSync('dist/THIRD-PARTY.txt', details.join('\n\n' + '='.repeat(72) + '\n\n'))
  writeFileSync(
    join(target, 'index.html'),
    `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>WaveBoard · Source &amp; licenses</title>
<style>body{max-width:44rem;margin:5vh auto;padding:0 1.5rem 3rem;color:#dbe7ea;background:#101619;font:16px/1.6 system-ui}a{color:#75e3c3;overflow-wrap:anywhere}li{margin:.28em 0}code{color:#e1bd81}</style>
<a href="../">← WaveBoard</a>
<h1>Source &amp; licenses</h1>
<p><a href="../THIRD-PARTY.txt">许可证与版权声明 · Full notices</a> · <a href="${app}/blob/${revision || 'main'}/docs/third-party.md">Build notes</a></p>
<p lang="zh">重建 Icarus 仿真器需要 iverilog 和 iverilog-wasm 两个源码包。将 iverilog 源码放入 iverilog-wasm 的 <code>upstream/</code> 目录，再按说明构建。</p>
<p>WaveBoard’s original code uses MIT. Icarus Verilog and its WASM driver use GPL-2.0-or-later. Yosys and YoWASP use ISC. The ELK components use EPL-2.0.</p>
<p>To rebuild Icarus, unpack the iverilog sources into the driver’s <code>upstream/</code> directory, then follow the driver README. Its <code>build/</code> directory contains the static linking shim and Docker build recipe.</p>
<ul>${links.map(([label, url]) => `<li><a href="${url}">${label}</a></li>`).join('\n')}</ul>
</html>
`,
  )
  console.log('Source and license index ready in ' + target)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) writeNotices()
