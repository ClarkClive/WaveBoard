import { useMemo, useState } from 'react'
import { Check, ChevronRight, CornerLeftUp, Folder, FolderTree, List, Search } from 'lucide-react'
import type { T } from '../model.ts'
import { bitRange, type Signal } from '../vcd.ts'
import './scope.css'

type PickerProps = {
  t: T
  signals: Signal[]
  selected: string[]
  toggle: (s: Signal) => void
  disabled?: (s: Signal) => boolean
}

/** The hierarchy comes from $scope tokens, never a split of the display path. */
function browse(signals: Signal[], scope: string[] | undefined, query: string) {
  const modules = new Map<string, number>()
  const matches: Signal[] = []
  const search = query.trim().toLowerCase()
  for (const s of signals) {
    if (scope) {
      if (!scope.every((name, i) => s.scope?.[i] === name)) continue
      const child = s.scope?.[scope.length]
      if (child && !search) {
        modules.set(child, (modules.get(child) ?? 0) + 1)
        continue
      }
    }
    if (!search || s.path.toLowerCase().includes(search)) matches.push(s)
  }
  return { modules: [...modules], matches }
}

export function ScopePicker({ t, signals, selected, toggle, disabled }: PickerProps) {
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<string[]>()
  const [limit, setLimit] = useState(100)
  const { modules, matches } = useMemo(() => browse(signals, scope, query), [signals, scope, query])
  const total = modules.length + matches.length
  const hierarchical = signals.some((s) => s.scope?.length)
  function enter(next?: string[]) {
    setScope(next)
    setQuery('')
    setLimit(100)
  }

  return (
    <div className="wb-picker">
      <div className="wb-scope-query">
        <label className="search">
          <Search />
          <input
            autoFocus
            placeholder={t('搜索信号或模块路径', 'Search by signal or module path')}
            aria-label={t('搜索信号或模块路径', 'Search by signal or module path')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(100)
            }}
          />
        </label>
        {hierarchical && (
          <button
            className="outline"
            aria-pressed={!!scope}
            onClick={() => enter(scope ? undefined : [])}
            title={
              scope ? t('查看全部信号', 'Show all signals') : t('按模块层级浏览', 'Browse by scope')
            }
          >
            {scope ? (
              <>
                <List />
                {t('全部', 'All')}
              </>
            ) : (
              <>
                <FolderTree />
                {t('层级', 'Scopes')}
              </>
            )}
          </button>
        )}
      </div>
      {scope && (
        <div className="wb-scope-path">
          <button
            disabled={!scope.length}
            aria-label={t('上一级模块', 'Parent scope')}
            onClick={() => enter(scope.slice(0, -1))}
          >
            <CornerLeftUp />
          </button>
          <code dir="rtl">
            <bdi>/ {scope.join(' / ')}</bdi>
          </code>
          <small>{total}</small>
        </div>
      )}
      <div className="results" key={JSON.stringify([query, scope])}>
        {modules.slice(0, limit).map(([name, count]) => (
          <button
            className="wb-scope-dir"
            key={'scope:' + name}
            onClick={() => enter([...(scope ?? []), name])}
          >
            <Folder />
            <code>{name}</code>
            <small>{count}</small>
            <ChevronRight />
          </button>
        ))}
        {matches.slice(0, Math.max(0, limit - modules.length)).map((s) => (
          <button
            key={'pin:' + s.id}
            onClick={() => toggle(s)}
            aria-pressed={selected.includes(s.id)}
            disabled={disabled?.(s)}
            title={s.path + ' ' + bitRange(s)}
          >
            <span className="check">{selected.includes(s.id) && <Check size={14} />}</span>
            <code>{scope && !query.trim() ? s.name : s.path}</code>
            <small>{bitRange(s) || '1 bit'}</small>
          </button>
        ))}
        {!total && <p>{t('没有匹配的信号', 'No matching signals')}</p>}
        {total > limit && (
          <button onClick={() => setLimit(limit + 100)}>
            {t('加载更多', 'Load more')} ({total - limit})
          </button>
        )}
      </div>
    </div>
  )
}
