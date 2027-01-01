import { useState, useRef, useEffect } from 'react'
import { ArrowRight, ArrowUpRight, Lightbulb, ScanLine, ArchiveRestore, X } from 'lucide-react'
import type { T } from '../model.ts'
import { portableBuild } from '../release.ts'
import './guide.css'

export function Guide({ t, close }: { t: T; close: () => void }) {
  const [page, set] = useState(0)
  const el = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = el.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const topics = [
    {
      label: t('点亮灯塔', 'Logic gates'),
      Icon: Lightbulb,
      href: '?view=learn&game=beacon',
      title: t('让灯塔在夜晚亮起来', 'Make the beacon light up at night'),
      action: t('打开第一款游戏', 'Play Beacon Circuit'),
      steps: [
        t(
          '切换「日光」开关。白天输入为 1，夜里输入为 0。',
          'Toggle the sunlight switch. The input is 1 in daylight and 0 at night.',
        ),
        t(
          '先试直连线，再试非门 NOT。观察哪种接法能让输出与输入相反。',
          'Compare the wire and the NOT gate. Which one reverses the input?',
        ),
        t(
          '运行验收。通过后点「打开工程」，查看电路对应的 Verilog 和波形。',
          'Verify the circuit. Once it passes, open it in Studio to inspect the Verilog and waveforms.',
        ),
      ],
    },
    {
      label: t('追踪一次等待', 'Trace a stall'),
      Icon: ScanLine,
      href: '?lab=stream&tool=trigger',
      title: t('为什么 5 次等待里有 1 次超时？', 'Why does one of five stalls time out?'),
      action: t('运行独立示例', 'Run a fresh example'),
      steps: [
        t(
          '观察 AXI4-Stream 的输出。valid 为 1 且 ready 为 0 时，数据正在等待接收。',
          'On the AXI4-Stream output, valid high and ready low mean the receiver is holding up a transfer.',
        ),
        t(
          '点击「超时」。从 235 ns 开始，接下来 3 个上升沿都没有完成握手。点「导出片段」查看这段波形。',
          'Choose Timeout. From 235 ns the next three rising edges all miss the handshake. Export the clip to inspect the waveform.',
        ),
        t(
          '回到「全部」，把条件 B 的窗口从 3 拍调到 4 拍。第 4 拍才恢复握手，原来的等待也就命中了。',
          'Return to All and extend the B window to four cycles. The handshake occurs on the fourth edge and now counts as a hit.',
        ),
      ],
    },
    {
      label: t('迁移工程', 'Back up work'),
      Icon: ArchiveRestore,
      href: '?view=studio&panel=backup',
      title: t('把快照和基准波形一起带走', 'Move code, snapshots and baselines together'),
      action: t('打开备份与迁移', 'Open project backup'),
      steps: [
        t(
          '在专业工作台点工程名，选「备份与迁移」，检查当前工程的文件清单、命名快照和基准波形。',
          'Click the project name in Studio. Open Project backup and review the files, snapshots and baselines.',
        ),
        t(
          '下载 .wbbackup 文件。在另一台电脑或离线版里，打开同一窗口并选择导入。',
          'Download the .wbbackup file. Open this same dialog on another device or in the portable version to import it.',
        ),
        t(
          '确认清单后恢复为副本。检查源码再运行。回归历史、编辑器偏好和游戏进度保留在原浏览器中。',
          'Review the manifest, restore a separate copy and inspect the code before running it. Regression history, editor settings and game progress stay in the original browser.',
        ),
      ],
    },
  ]
  const item = topics[page]
  return (
    <dialog
      ref={el}
      data-testid="first-guide"
      className="first-guide"
      aria-labelledby="first-guide-title"
      onCancel={close}
      onMouseDown={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <div className="first-inner">
        <div className="first-head">
          <b id="first-guide-title">{t('快速上手', 'Quick start')}</b>
          <button aria-label={t('关闭', 'Close')} onClick={close}>
            <X />
          </button>
        </div>
        <div className="first-links">
          {topics.map(({ label, Icon }, i) => (
            <button
              key={i}
              aria-pressed={i === page}
              onClick={() => set(i)}
              data-testid={'guide-topic-' + i}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
        <section aria-live="polite">
          <h2>{item.title}</h2>
          <ol>
            {item.steps.map((step, i) => (
              <li key={i}>
                <span>{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </section>
        <div className="first-actions">
          {!portableBuild() && (
            <a
              href={
                'https://github.com/ClarkClive/WaveBoard/blob/main/docs/' +
                t('labs', 'README.en') +
                '.md'
              }
              target="_blank"
              rel="noreferrer"
            >
              {t('完整手册', 'Full guide')}
              <ArrowUpRight />
            </a>
          )}
          <a className="first-cta" href={'./' + item.href} data-testid="guide-open">
            {item.action}
            <ArrowRight />
          </a>
        </div>
      </div>
    </dialog>
  )
}
