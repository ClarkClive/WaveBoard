import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus,
  FolderInput,
  FolderOpen,
  FileCode2,
  ChevronDown,
  PanelLeft,
  Expand,
  Shrink,
  Settings2,
  Braces,
  FileText,
  Pencil,
  Trash2,
  ListTree,
  Wand2,
  FilePlus,
  Code2,
} from 'lucide-react'
import { Code, type Jump } from './Code.tsx'
import type { Diagnostic } from '../simulator/icarus.ts'
import type { T } from '../model.ts'
import { Dialog } from '../Dialogs.tsx'
import { definitions, makeBench } from './hdl.ts'
import {
  validName,
  roleOf,
  importSources,
  checkFiles,
  type Project,
  type DesignFile,
} from './project.ts'

type Props = {
  reading: import('./Reading.tsx').Reading
  focusMode: boolean
  toggleFocus: () => void
  t: T
  watches?: import('react').ReactNode
  probe: (token: string) => void
  p: Project
  patch: (data: Partial<Project>) => void
  jump?: Jump
  go: (file: string, line: number) => void
  diagnostics: Diagnostic[]
  settings: () => void
  notify: (s: string) => void
}
export function Editor({
  reading,
  focusMode,
  toggleFocus,
  watches,
  probe,
  t,
  p,
  patch,
  jump,
  go,
  diagnostics,
  settings,
  notify,
}: Props) {
  const [wide, setWide] = useState(() => window.innerWidth > 1040)
  const [panes, setPanes] = useState(() => {
    let wide = false
    try {
      wide = localStorage.getItem('wb:tree') === 'visible'
    } catch {
      /* optional */
    }
    return { wide, narrow: false }
  })
  const size = wide ? 'wide' : 'narrow'
  const open = panes[size]
  useEffect(() => {
    const screen = matchMedia('(max-width:1040px)')
    const resize = () => setWide(!screen.matches)
    screen.addEventListener('change', resize)
    return () => screen.removeEventListener('change', resize)
  }, [])
  const [edit, setEdit] = useState<'new' | 'edit' | 'remove' | 'generate'>()
  const input = useRef<HTMLInputElement>(null)
  const latestFiles = useRef(p.files)
  latestFiles.current = p.files
  const [error, setError] = useState('')
  const current = p.files.find((f) => f.name === p.active) ?? p.files[0]
  const outline = useMemo(() => p.files.flatMap((f) => definitions(f.name, f.text)), [p.files])
  const top = outline.find((d) => d.module === p.top)
  const close = () => {
    setEdit(undefined)
    setError('')
  }
  const setFile = (name: string) => patch({ active: name })
  function change(data: Partial<DesignFile>) {
    patch({
      files: p.files.map((f) => (f === current ? { ...f, ...data } : f)),
      active: data.name ?? current.name,
    })
  }
  async function addSources(files: File[]) {
    try {
      const added = await importSources(files)
      // File reads are asynchronous. Merge into the latest editor revision.
      const combined = [...latestFiles.current, ...added]
      checkFiles(combined)
      latestFiles.current = combined
      patch({ files: combined, active: added[0].name })
    } catch (e) {
      notify((e as Error).message)
    }
  }
  function submit(form: HTMLFormElement) {
    const data = new FormData(form)
    const name = String(data.get('name')).trim()
    if (!validName(name)) {
      setError(
        t(
          '使用英文文件名和 .v / .sv / .vh / .mem 等扩展名。',
          'Use an ASCII filename with .v, .sv, .vh, .mem etc.',
        ),
      )
      return
    }
    if (
      p.files.some(
        (f) => f.name.toLowerCase() === name.toLowerCase() && (edit !== 'edit' || f !== current),
      )
    ) {
      setError(t('该文件已存在', 'File already exists'))
      return
    }
    if (edit !== 'edit' && p.files.length >= 64) {
      setError('64 files max')
      return
    }
    const role = data.get('role') as DesignFile['role']
    if (edit === 'edit') change({ name, role })
    else if (edit === 'generate' && top) {
      try {
        const period = Number(data.get('period')),
          duration = Number(data.get('duration'))
        const text = makeBench(top, period, duration)
        const files: DesignFile[] = [
          ...p.files.map((f) => (f.role === 'tb' ? { ...f, role: 'data' as const } : f)),
          { name, role: 'tb', text },
        ]
        checkFiles(files)
        patch({ active: name, bench: 'tb', clock: period, duration, files })
      } catch (e) {
        setError((e as Error).message)
        return
      }
    } else {
      const files = [
        ...p.files,
        { name, text: role === 'data' ? '' : '`timescale 1ns/1ns\n', role: role || roleOf(name) },
      ]
      try {
        checkFiles(files)
      } catch (e) {
        setError((e as Error).message)
        return
      }
      patch({ active: name, files })
    }
    close()
  }
  const tools = [
    [FilePlus, t('新建文件', 'New file'), () => setEdit('new')],
    [FolderInput, t('导入源码', 'Import files'), () => input.current?.click()],
    [Wand2, t('生成测试平台', 'Generate testbench'), () => setEdit('generate')],
    [Pencil, t('文件设置', 'Edit file'), () => setEdit('edit')],
  ] as const
  return (
    <section className="editor-pane panel">
      <div className="files-bar">
        <button
          onClick={() => {
            setPanes({ ...panes, [size]: !open })
            if (wide)
              try {
                localStorage.setItem('wb:tree', !open ? 'visible' : 'hidden')
              } catch {
                /* optional */
              }
          }}
          aria-pressed={open}
          aria-label={t('项目文件', 'Project files')}
          title={t('项目文件', 'Project files')}
        >
          <PanelLeft />
        </button>
        <div className="file-tabs">
          {p.files.map((f) => (
            <button key={f.name} aria-pressed={f === current} onClick={() => setFile(f.name)}>
              <FileGlyph file={f} />
              {f.name}
            </button>
          ))}
        </div>
        <button onClick={() => setEdit('new')} aria-label={t('添加源文件', 'Add file')}>
          <Plus />
        </button>
        <button onClick={() => setEdit('edit')} aria-label={t('当前文件设置', 'File settings')}>
          <Settings2 />
        </button>
        <button
          data-testid="focus-editor"
          aria-pressed={focusMode}
          onClick={toggleFocus}
          title={focusMode ? t('退出专注 (Esc)', 'Exit focus (Esc)') : t('专注编辑', 'Focus editor')}
        >
          {focusMode ? <Shrink /> : <Expand />}
        </button>
      </div>
      <div className="editor-body">
        {open && (
          <aside className="filetree">
            <div className="file-label">
              <FolderOpen />
              {t('项目文件', 'Files')}
              <ChevronDown />
            </div>
            {p.files.map((f) => (
              <button key={f.name} onClick={() => setFile(f.name)} aria-pressed={f === current}>
                <FileGlyph file={f} />
                <span>{f.name}</span>
                {f.role === 'tb' && <small>TB</small>}
              </button>
            ))}
            <div className="file-toolbar">
              {tools.map(([Icon, name, fn]) => (
                <button key={name} title={name} aria-label={name} onClick={fn}>
                  <Icon />
                </button>
              ))}
            </div>
            <div className="file-label">
              <ListTree />
              {t('模块大纲', 'Modules')}
            </div>
            {outline.map((d, i) => (
              <button key={i} title={d.file + ' · ' + d.line} onClick={() => go(d.file, d.line)}>
                <Braces />
                <span>{d.module}</span>
                {d === top && <small>TOP</small>}
              </button>
            ))}
            {watches}
            <div className="signal-tip">
              {' '}
              <kbd>Alt</kbd> {t('+ 单击信号探测', '+ click to probe')}{' '}
            </div>
            <button className="tool-settings" onClick={settings}>
              <Settings2 />
              {t('项目配置', 'Settings')}
            </button>
          </aside>
        )}
        <article
          className={'code-wrap' + (reading.paper ? ' code-paper' : '')}
          style={
            {
              '--read-size': reading.size + 'px',
              '--read-line': reading.line,
            } as import('react').CSSProperties
          }
        >
          <Code
            reading={reading}
            probe={probe}
            file={current}
            change={(text) => change({ text })}
            jump={jump}
            diagnostics={diagnostics}
          />
        </article>
      </div>
      <input
        hidden
        ref={input}
        type="file"
        accept=".v,.sv,.vh,.svh,.mem,.hex,.dat,.txt,.vl"
        multiple
        onChange={(e) => {
          void addSources(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      {edit && (
        <Dialog
          close={close}
          title={
            edit === 'remove'
              ? t('移除源文件', 'Remove file')
              : edit === 'generate'
                ? t('生成测试平台', 'Generate testbench')
                : edit === 'new'
                  ? t('新建文件', 'New file')
                  : t('文件设置', 'File settings')
          }
        >
          {edit === 'remove' ? (
            <>
              <p>
                {t('将从当前工程移除 ', 'This removes ')}
                {current.name}
                {t('，引用该文件的模块也需要更新。', ' from the project. Update any references.')}
              </p>
              <footer>
                <button onClick={close}>{t('取消', 'Cancel')}</button>
                <button
                  className="danger"
                  onClick={() => {
                    const files = p.files.filter((f) => f !== current)
                    patch({ files, active: files[0].name })
                    close()
                  }}
                >
                  {t('确认移除', 'Remove')}
                </button>
              </footer>
            </>
          ) : (
            <form
              className="settings"
              onSubmit={(e) => {
                e.preventDefault()
                submit(e.currentTarget)
              }}
            >
              <label>
                {t('文件名', 'Filename')}
                <input
                  autoFocus
                  required
                  name="name"
                  placeholder="module.v"
                  defaultValue={
                    edit === 'edit' ? current.name : edit === 'generate' ? 'generated_tb.v' : ''
                  }
                />
              </label>
              {edit === 'generate' ? (
                <>
                  <p>
                    {t(
                      '读取顶层模块的 ANSI 端口，生成时钟、复位、实例和 VCD 输出。已有测试文件将保留并标记为辅助文件，不再作为编译入口。',
                      'Create a testbench for the ANSI top module. Existing benches will be kept as auxiliary files.',
                    )}
                  </p>
                  <label>
                    {t('时钟周期 (ns)', 'Period (ns)')}
                    <input
                      type="number"
                      min={2}
                      step={2}
                      max={1000000}
                      name="period"
                      defaultValue={p.clock}
                      required
                    />
                  </label>
                  <label>
                    {t('总时长 (ns)', 'Duration (ns)')}
                    <input
                      type="number"
                      min={4}
                      max={1e9}
                      name="duration"
                      defaultValue={p.duration}
                      required
                    />
                  </label>
                  <p>
                    {top && !top.unsupported
                      ? top.module + ' · ' + top.ports.map((port) => port.name + port.range).join(', ')
                      : t(
                          '请先配置顶层模块，需要显式位宽的 ANSI 端口。',
                          'Select a top module with fixed-width ANSI ports.',
                        )}
                  </p>
                </>
              ) : (
                <label>
                  {t('文件类型', 'Role')}
                  <select name="role" defaultValue={edit === 'edit' ? current.role : 'rtl'}>
                    <option value="rtl">RTL</option>
                    <option value="tb">Testbench</option>
                    <option value="data">{t('头文件 / 数据', 'Header / data')}</option>
                  </select>
                </label>
              )}
              {error && <p className="problem">{error}</p>}
              <footer>
                {edit === 'edit' ? (
                  <button
                    disabled={p.files.length === 1}
                    className="danger"
                    onClick={() => setEdit('remove')}
                    type="button"
                  >
                    <Trash2 />
                    {t('移除', 'Remove')}
                  </button>
                ) : (
                  <button onClick={close} type="button">
                    {t('取消', 'Cancel')}
                  </button>
                )}
                <button className="primary" disabled={edit === 'generate' && (!top || top.unsupported)}>
                  {t('保存', 'Save')}
                </button>
              </footer>
            </form>
          )}
        </Dialog>
      )}
    </section>
  )
}
function FileGlyph({ file }: { file: DesignFile }) {
  return file.role === 'rtl' ? (
    <Code2 className="rtl-icon" />
  ) : file.role === 'tb' ? (
    <FileCode2 className="tb-icon" />
  ) : (
    <FileText />
  )
}
