import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, CaseSensitive, FileCode2, FileText, Search, WholeWord, X } from 'lucide-react'
import type { T } from '../model.ts'
import type { Project } from './project.ts'
import { FIND_LIMITS, findText, type FileScope } from './findText.ts'
import './find.css'

type Props = { p: Project; t: T; go: (file: string, line: number) => void }

export function Find({ p, t, go }: Props) {
  const [query, setQuery] = useState('')
  const [caseSensitive, setCase] = useState(false)
  const [wholeWord, setWord] = useState(false)
  const [role, setRole] = useState<FileScope>('all')
  const [selected, select] = useState(0)
  const box = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const { rows, groups, problem, truncated } = useMemo(
    () => findText(p.files, query, { role, caseSensitive, wholeWord }),
    [p.files, query, role, caseSensitive, wholeWord],
  )
  const index = Math.min(rows.length - 1, selected)
  const roles = { all: t('全部', 'All'), rtl: 'RTL', tb: 'TB', data: t('辅助文件', 'Data') }
  const reset = () => {
    select(0)
    box.current?.focus()
  }
  useEffect(() => {
    // The containing Dialog calls showModal after its children mount.
    queueMicrotask(() => box.current?.focus())
  }, [])
  useEffect(() => {
    if (index === 0 && list.current) list.current.scrollTop = 0
    else list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [index, rows])

  const notice =
    problem === 'query'
      ? t(
          `请输入单行文本，最多 ${FIND_LIMITS.query} 个字符。`,
          `Enter a single line of up to ${FIND_LIMITS.query} characters.`,
        )
      : problem === 'size'
        ? t('当前草稿过大，请选择一种文件类型。', 'Draft too large. Narrow the file filter.')
        : !query
          ? t(
              '在当前工程的源文件中查找，包括未保存的编辑。',
              'Search the current project, including unsaved edits.',
            )
          : t(
              '没有匹配的行。试试修改查找内容或筛选条件。',
              'No matching lines. Try another phrase or filter.',
            )
  return (
    <div className="wb-find" data-testid="find-dialog">
      <div className="wf-input">
        <Search />
        <input
          ref={box}
          data-testid="find-input"
          role="combobox"
          aria-label={t('查找内容', 'Search text')}
          placeholder={t('输入信号名、常量或文本', 'Find a signal, constant or text')}
          aria-expanded={rows.length > 0}
          aria-controls={id}
          aria-autocomplete="list"
          aria-activedescendant={index >= 0 ? id + '-' + index : undefined}
          value={query}
          autoCorrect="off"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(e) => {
            setQuery(e.currentTarget.value)
            select(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || index < 0 || e.altKey || e.ctrlKey || e.metaKey) return
            if (e.key === 'Enter') {
              e.preventDefault()
              const target = rows[index]
              go(target.file, target.line)
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              select((index + rows.length + (e.key === 'ArrowDown' ? 1 : -1)) % rows.length)
            }
          }}
        />
        {query && (
          <button
            type="button"
            aria-label={t('清空查找', 'Clear search')}
            title={t('清空查找', 'Clear search')}
            onClick={() => {
              setQuery('')
              reset()
            }}
          >
            <X />
          </button>
        )}
        <button
          type="button"
          data-testid="find-case"
          aria-label={t('区分大小写', 'Match case')}
          title={t('区分大小写', 'Match case')}
          aria-pressed={caseSensitive}
          onClick={() => {
            setCase(!caseSensitive)
            reset()
          }}
        >
          <CaseSensitive />
        </button>
        <button
          type="button"
          data-testid="find-word"
          aria-label={t('完整标识符', 'Whole identifier')}
          title={t('完整标识符', 'Whole identifier')}
          aria-pressed={wholeWord}
          onClick={() => {
            setWord(!wholeWord)
            reset()
          }}
        >
          <WholeWord />
        </button>
      </div>
      <div className="wf-filter">
        <div role="group" aria-label={t('文件类型', 'File type')}>
          {(Object.keys(roles) as FileScope[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === role}
              data-testid={'find-' + key}
              onClick={() => {
                setRole(key)
                reset()
              }}
            >
              {roles[key]}
            </button>
          ))}
        </div>
        <span role="status" data-testid="find-count">
          {!query || problem
            ? null
            : truncated
              ? t(
                  `仅显示前 ${rows.length} 行，请缩小范围`,
                  `First ${rows.length} lines shown. Refine the search.`,
                )
              : t(
                  `${groups.length} 个文件 · ${rows.length} 行`,
                  `${groups.length} file${groups.length === 1 ? '' : 's'} · ${rows.length} line${rows.length === 1 ? '' : 's'}`,
                )}
        </span>
      </div>
      {!rows.length && (
        <div className="wf-message" role="status">
          {notice}
        </div>
      )}
      <div
        className="wf-list"
        role="listbox"
        ref={list}
        id={id}
        aria-label={t('匹配行', 'Matching lines')}
        hidden={!rows.length}
      >
        {groups.map(({ file, role, offset, count }) => (
          <div key={file} role="group" aria-label={file} data-testid="find-group">
            <div className="wf-file">
              {role === 'data' ? <FileText /> : <FileCode2 />}
              <b title={file}>{file}</b>
              <span>{roles[role]}</span>
              <small>{count}</small>
            </div>
            {rows.slice(offset, offset + count).map(({ line, parts }, i) => (
              <button
                key={line}
                type="button"
                role="option"
                aria-selected={index === offset + i}
                tabIndex={-1}
                data-line={line}
                id={id + '-' + (offset + i)}
                title={file + ':' + line}
                onClick={() => go(file, line)}
              >
                <span>{line}</span>
                <code dir="ltr">
                  {parts.map(({ text, highlight }, j) =>
                    highlight ? <mark key={j}>{text}</mark> : text,
                  )}
                </code>
                <ArrowUpRight />
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="wf-keys">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd>
          {t('选择', 'Select')}
        </span>
        <span>
          <kbd>Enter</kbd>
          {t('打开', 'Open')}
        </span>
        <span>
          <kbd>Esc</kbd>
          {t('关闭', 'Close')}
        </span>
        {index >= 0 && (
          <b>
            {index + 1} / {rows.length}
          </b>
        )}
      </div>
    </div>
  )
}
