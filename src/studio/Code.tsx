import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import { basicSetup } from 'codemirror'
import { EditorView, keymap } from '@codemirror/view'
import { EditorState, Compartment } from '@codemirror/state'
import { StreamLanguage, syntaxHighlighting, HighlightStyle, indentUnit } from '@codemirror/language'
import { verilog } from '@codemirror/legacy-modes/mode/verilog'
import { tags } from '@lezer/highlight'
import { setDiagnostics } from '@codemirror/lint'
import { indentWithTab } from '@codemirror/commands'
import { snippetCompletion, type CompletionContext } from '@codemirror/autocomplete'
import { type Diagnostic } from '../simulator/icarus.ts'
import { type DesignFile } from './project.ts'

import type { Reading } from './Reading.tsx'
const wrapping = new Compartment()
const syntax = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.controlKeyword], color: 'var(--ed-key,#b9a2fa)' },
  {
    tag: [tags.typeName, tags.definitionKeyword, tags.standard(tags.variableName)],
    color: 'var(--ed-name,#64dfc3)',
  },
  { tag: [tags.number, tags.bool, tags.atom, tags.literal], color: 'var(--ed-number,#f9b77b)' },
  { tag: [tags.string, tags.regexp], color: 'var(--ed-string,#b3e897)' },
  { tag: tags.comment, color: 'var(--ed-comment,#8194ac)', fontStyle: 'italic' },
  { tag: tags.operator, color: 'var(--ed-blue,#85c3ff)' },
  { tag: tags.meta, color: 'var(--ed-order,#79b4ff)' },
  { tag: tags.definition(tags.variableName), color: 'var(--ed-order,#8dcdff)' },
])
const theme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: '#151b26',
      color: '#dae4f5',
      fontSize: 'var(--read-size,14px)',
    },
    '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: 'var(--read-line,1.72)', overflow: 'auto' },
    '.cm-gutters': {
      backgroundColor: '#151b26',
      color: '#667890',
      borderRight: '1px solid #242c36',
      minWidth: '42px',
    },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 6px' },
    '.cm-content': { caretColor: '#70e8bc', padding: '14px 0' },
    '.cm-line': { paddingLeft: '17px' },
    '.cm-activeLine,.cm-activeLineGutter': { backgroundColor: '#192438' },
    '.cm-activeLineGutter': { color: '#79cdb6' },
    '.cm-cursor': { borderLeftColor: '#9ff8d7' },
    '&.cm-focused': { outline: 'none' },
    '&.cm-focused .cm-selectionBackground,.cm-selectionBackground': { backgroundColor: '#2b4d61' },
    '.cm-tooltip,.cm-tooltip-autocomplete,.cm-panels': {
      backgroundColor: '#1b242e',
      color: '#d9e5f0',
      border: '1px solid #394858',
    },
    '.cm-panels input': { background: '#10141b', color: '#eee' },
    '.cm-panels button': { color: '#d0d6db', background: '#29323d' },
    '.cm-foldPlaceholder': { backgroundColor: '#29313b', border: 'none', color: '#cfdae5' },
  },
  { dark: true },
)
const words =
  'always always_ff always_comb assign begin case default else end endcase endmodule endfunction function generate endgenerate if initial input inout integer localparam logic module negedge output parameter posedge reg reset signed task endtask wire while'
    .split(' ')
    .map((label) => ({ label, type: 'keyword' }))
function complete(ctx: CompletionContext) {
  const token = ctx.matchBefore(/[\w$]+/)
  if (!token && !ctx.explicit) return null
  return {
    from: token?.from ?? ctx.pos,
    options: [
      snippetCompletion('always @(posedge ${clk}) begin\n  ${}\nend', {
        label: 'always @(posedge)',
        type: 'function',
      }),
      snippetCompletion('initial begin\n  $dumpfile("trace.vcd");\n  $dumpvars(0, ${tb});\nend', {
        label: 'dumpvars',
        type: 'function',
      }),
      ...words,
      ...Array.from(
        new Set(
          ctx.state.doc
            .toString()
            .slice(0, 50000)
            .match(/[a-zA-Z_]\w+/g),
        ),
      )
        .slice(0, 500)
        .map((label) => ({ label, type: 'variable' })),
    ],
  }
}
export type Jump = { file: string; line: number }
type Props = {
  reading: Reading
  probe: (token: string) => void
  file: DesignFile
  change: (text: string) => void
  diagnostics: Diagnostic[]
  jump?: Jump
}
export function Code({ reading, probe, file, change, diagnostics, jump }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const request = useRef(probe)
  request.current = probe
  const latest = useRef(change)
  latest.current = change
  // Each tab retains its undo stack and scroll offset while this project is open.
  const tabs = useRef(new Map<string, { state: EditorState; top: number; left: number }>())
  const handled = useRef<Jump | undefined>(undefined)
  const [position, setPosition] = useState('1:1')
  useLayoutEffect(() => {
    const cached = tabs.current.get(file.name)
    tabs.current.delete(file.name)
    const restore = cached?.state.doc.toString() === file.text ? cached : undefined
    const view = new EditorView({
      parent: host.current!,
      state:
        restore?.state ??
        EditorState.create({
          doc: file.text,
          extensions: [
            basicSetup,
            wrapping.of([]),
            EditorView.domEventHandlers({
              mousedown(event, view) {
                if (!event.altKey || event.button !== 0) return false
                const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
                const word = pos == null ? null : view.state.wordAt(pos)
                if (!word) return false
                event.preventDefault()
                request.current(view.state.sliceDoc(word.from, word.to))
                return true
              },
            }),
            keymap.of([
              {
                key: 'Alt-Enter',
                run: (view) => {
                  const sel = view.state.selection.main
                  const token = sel.empty ? view.state.wordAt(sel.head) : sel
                  if (!token) return false
                  request.current(view.state.sliceDoc(token.from, Math.min(token.to, token.from + 180)))
                  return true
                },
              },
            ]),
            indentUnit.of('  '),
            EditorState.tabSize.of(2),
            keymap.of([indentWithTab]),
            StreamLanguage.define(verilog),
            syntaxHighlighting(syntax),
            theme,
            EditorState.languageData.of(() => [{ autocomplete: complete }]),
            EditorView.contentAttributes.of({ 'aria-label': file.name, spellcheck: 'false' }),
            EditorView.updateListener.of((update) => {
              if (update.docChanged) latest.current(update.state.doc.toString())
              if (update.selectionSet || update.docChanged) {
                const cursor = update.state.selection.main.head
                const line = update.state.doc.lineAt(cursor)
                setPosition(line.number + ':' + (cursor - line.from + 1))
              }
            }),
          ],
        }),
    })
    editor.current = view
    const at = view.state.selection.main.head
    const line = view.state.doc.lineAt(at)
    setPosition(line.number + ':' + (at - line.from + 1))
    if (restore) {
      view.scrollDOM.scrollTop = restore.top
      view.scrollDOM.scrollLeft = restore.left
    }
    return () => {
      const cache = tabs.current
      if (cache.size >= 12) cache.delete(cache.keys().next().value!)
      cache.set(file.name, {
        state: view.state,
        top: view.scrollDOM.scrollTop,
        left: view.scrollDOM.scrollLeft,
      })
      view.destroy()
      editor.current = null
    }
  }, [file.name])
  useLayoutEffect(() => {
    const view = editor.current
    if (!view) return
    view.dispatch({ effects: wrapping.reconfigure(reading.wrap ? EditorView.lineWrapping : []) })
    view.requestMeasure()
  }, [reading, file.name])
  useLayoutEffect(() => {
    const view = editor.current
    if (!view || file.text === view.state.doc.toString()) return
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: file.text } })
  }, [file.text])
  useEffect(() => {
    const view = editor.current
    if (!view || !jump || jump.file !== file.name || jump === handled.current) return
    handled.current = jump
    const from = view.state.doc.line(Math.max(1, Math.min(jump.line, view.state.doc.lines))).from
    view.dispatch({
      selection: { anchor: from },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    })
    view.focus()
  }, [file.name, jump])
  useEffect(() => {
    const view = editor.current
    if (!view) return
    view.dispatch(
      setDiagnostics(
        view.state,
        diagnostics
          .filter((d) => d.file === file.name && d.line > 0 && d.line <= view.state.doc.lines)
          .map((d) => {
            const line = view.state.doc.line(d.line)
            return { from: line.from, to: line.to, severity: d.severity, message: d.message }
          }),
      ),
    )
  }, [file.name, diagnostics])
  return (
    <>
      <div ref={host} className="code-view" />
      <div className="code-status">
        <span>{file.name}</span>
        <span>
          {file.name.endsWith('.sv') ? 'SystemVerilog' : file.role === 'data' ? 'Data' : 'Verilog'}
        </span>
        <span>UTF-8</span>
        <span>{position}</span>
      </div>
    </>
  )
}
