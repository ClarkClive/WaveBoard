import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Search } from 'lucide-react'
import type { T } from '../model.ts'
export type Command = {
  group: string
  title: string
  keywords?: string
  key?: string
  action: () => void
}
export function Commands({ items, t }: { items: Command[]; t: T }) {
  const [q, query] = useState('')
  const [current, move] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const filtered = useMemo(() => {
    const search = q.toLowerCase().trim().split(/\s+/)
    return items.filter((c) =>
      search.every((s) =>
        [c.title, c.group, c.key ?? '', c.keywords ?? ''].join(' ').toLowerCase().includes(s),
      ),
    )
  }, [items, q])
  const index = Math.min(filtered.length - 1, current)
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [index, q])
  return (
    <div className="wb-commands">
      <label>
        <Search />
        <input
          value={q}
          ref={input}
          placeholder={t('搜索操作、文件、实验或挑战', 'Find an action, file, lab or challenge')}
          onChange={(e) => {
            query(e.target.value)
            move(0)
          }}
          aria-label={t('搜索命令', 'Search commands')}
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls="wb-results"
          aria-activedescendant={index >= 0 ? 'cmd-' + index : undefined}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || index < 0) return
            if (e.key === 'Enter') {
              e.preventDefault()
              filtered[index].action()
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              move((index + filtered.length + (e.key === 'ArrowDown' ? 1 : -1)) % filtered.length)
            }
          }}
        />
        <kbd>Esc</kbd>
      </label>
      <div role="listbox" id="wb-results" ref={list}>
        {filtered.map((c, i) => (
          <button
            key={i}
            id={'cmd-' + i}
            role="option"
            aria-selected={i === index}
            tabIndex={-1}
            onClick={c.action}
          >
            <small>{c.group}</small>
            <span>{c.title}</span>
            {c.key ? <kbd>{c.key}</kbd> : <ArrowUpRight />}
          </button>
        ))}
        {!filtered.length && <p>{t('无匹配结果。', 'No results.')}</p>}
      </div>
      <footer>
        <small>
          ↑ ↓　{t('选择', 'Select')}　　 ↵　{t('打开', 'Open')}
        </small>
      </footer>
    </div>
  )
}
