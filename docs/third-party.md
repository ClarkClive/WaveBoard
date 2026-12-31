# 软件来源与许可证 · Sources and licenses

[完整声明 / Full notices](https://clarkclive.github.io/WaveBoard/THIRD-PARTY.txt) · [源码下载 / Source downloads](https://clarkclive.github.io/WaveBoard/third-party/) · [SHA-256](https://clarkclive.github.io/WaveBoard/third-party/SHA256SUMS.txt)

WaveBoard 的原创代码采用 [MIT 许可证](../LICENSE)。浏览器中的仿真、综合、布图及界面组件各自保留上游许可证。发布页提供项目源码、工具链源码包和构建说明。下载这些源码包只在重建工具链时需要，打开实验室不会下载源码包。

WaveBoard’s original code is available under [MIT](../LICENSE). The distributed components retain their upstream licenses. The release index provides the WaveBoard source revision, the toolchain sources and their notices. The browser app loads the compiled tools independently of these source downloads.

## 工具链 · Toolchain

| 功能 / Component | 对应源码 / Source revision | License |
| --- | --- | --- |
| Verilog compiler and simulator, Stephen Williams and contributors | [Icarus Verilog 12.0](https://github.com/steveicarus/iverilog/tree/4fd5291632232fbe1ba49b2c26bb6b2bf1c6c9cf) | [GPL-2.0-or-later](https://github.com/steveicarus/iverilog/blob/4fd5291632232fbe1ba49b2c26bb6b2bf1c6c9cf/COPYING) |
| WebAssembly driver, worker and static linking shim | [iverilog-wasm 12.0.0-rc.1](https://github.com/aimarket/iverilog-wasm/tree/ec503690990a3a3cb12ba74505a7a386279a2e9b) | GPL-2.0-or-later · [Author notice](https://github.com/aimarket/iverilog-wasm/blob/ec503690990a3a3cb12ba74505a7a386279a2e9b/NOTICE) |
| Compiler runtime and C library | [Emscripten 3.1.74](https://github.com/emscripten-core/emscripten/blob/1092ec30a3fb1d46b1782ff1b4db5094d3d06ae5/LICENSE) · [musl](https://github.com/emscripten-core/emscripten/blob/1092ec30a3fb1d46b1782ff1b4db5094d3d06ae5/system/lib/libc/musl/COPYRIGHT) | MIT · See the linked notices for individual components |
| RTL synthesis, Claire Xenia Wolf and contributors | [Yosys 0.50](https://github.com/YosysHQ/yosys/tree/b5170e1394f602c607e75bdbb1a2b637118f2086) | [ISC](https://github.com/YosysHQ/yosys/blob/b5170e1394f602c607e75bdbb1a2b637118f2086/COPYING) |
| WebAssembly synthesis packaging and embedded runtime, Catherine and contributors | [@yowasp/yosys 0.50.857](https://github.com/YoWASP/yosys/tree/8eb3167a5afebc6dfb16cfff6cddb9f5f0b14f50) · [@yowasp/runtime 9.0.44](https://github.com/YoWASP/runtime-js/tree/9185bfb3bf079a470d524a0079027ccf73f3e177) | [ISC](https://github.com/YoWASP/yosys/blob/8eb3167a5afebc6dfb16cfff6cddb9f5f0b14f50/LICENSE.txt) |
| Schematic layout, Kiel University and contributors | [elkjs 0.11.0](https://github.com/kieler/elkjs/tree/37e798513db6e88b2e205b8239ed4e387d5f24d0) · [Eclipse Layout Kernel 0.11.0](https://github.com/eclipse-elk/elk/tree/54123e884b1ae743b453260f713b20c9bf5787f2) | [EPL-2.0](https://github.com/kieler/elkjs/blob/37e798513db6e88b2e205b8239ed4e387d5f24d0/LICENSE.md) |

The [lockfile](../package-lock.json) records frontend dependency versions. The notices include React, React DOM, Scheduler, CodeMirror, Lezer, fflate, Lucide and the Feather-derived icons, Inter, JetBrains Mono and their production dependencies. The standalone viewer embeds its own smaller set of notices.

## 重建 Icarus · Rebuild Icarus

下载 [WASM 驱动包](https://clarkclive.github.io/WaveBoard/third-party/iverilog-wasm-12.0.0-rc.1.tar.gz) 和 [Icarus 源码包](https://clarkclive.github.io/WaveBoard/third-party/iverilog-12.0.tar.gz)。将两个归档放到同一个空目录，在安装了 Node.js、npm 和 Docker 的 Linux 环境中执行下列命令。

Download both archives linked above into a fresh directory. The driver archive contains TypeScript sources, a Dockerfile, the build script and `build/dlshim.c`. The Icarus archive supplies the `upstream/` submodule. With Node.js, npm and Docker available on Linux, use the following commands.

```sh
mkdir driver
tar -xzf iverilog-wasm-12.0.0-rc.1.tar.gz --strip-components=1 -C driver
mkdir -p driver/upstream
tar -xzf iverilog-12.0.tar.gz --strip-components=1 -C driver/upstream
cd driver
npm ci
npm run build:wasm
npm run build
npm test
```

The output directories are `wasm/` and `dist/`. See the [upstream build instructions](https://github.com/aimarket/iverilog-wasm/tree/ec503690990a3a3cb12ba74505a7a386279a2e9b#building-from-source) for the Docker image and parity tests.

## 发布流程 · Release process

1. After `npm ci`, `npm run build` generates `dist/THIRD-PARTY.txt` and `dist/third-party/index.html` without fetching source archives. It copies the driver's `COPYING`, `NOTICE`, Dockerfile, shim and build script verbatim.
2. Before publishing, run `node scripts/sources.mjs`. This downloads the seven pinned source archives and two runtime notices, verifies SHA-256, and updates the index to use the local copies. GitHub Actions also archives the WaveBoard revision it built.
3. For a dependency update, review the [source pins](../scripts/notices.mjs) against the npm release’s `gitHead` or [YoWASP build provenance](https://registry.npmjs.org/-/npm/v1/attestations/@yowasp%2fyosys@0.50.857), the Icarus `NOTICE` and upstream release tags. Check the contents before accepting a new checksum.
