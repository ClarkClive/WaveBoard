import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FIND_LIMITS, findText, type FindRow } from '../src/studio/findText.ts'
import { MAX_PROJECT_BYTES, type DesignFile } from '../src/studio/project.ts'

function source(text: string, name = 'core.v', role: DesignFile['role'] = 'rtl'): DesignFile {
  return { name, text, role }
}
const joined = (row: FindRow) => row.parts.map((part) => part.text).join('')
const marked = (row: FindRow) => row.parts.filter((part) => part.highlight).map((part) => part.text)

test('literal single-line matches group by file with one destination per CodeMirror line', () => {
  const files = [
    source('first\r\nwire clk; // CLK\r\n\r\nsecond\rnext(clk)\nclk'),
    source('no matches', 'data.hex', 'data'),
    source('module tb;\ninitial CLK = 0;', 'tests/tb.v', 'tb'),
  ]
  const { rows, groups, truncated } = findText(files, 'clk')
  assert.deepEqual(groups, [
    { file: 'core.v', role: 'rtl', offset: 0, count: 3 },
    { file: 'tests/tb.v', role: 'tb', offset: 3, count: 1 },
  ])
  assert.deepEqual(
    rows.map((r) => [r.file, r.line]),
    [
      ['core.v', 2],
      ['core.v', 5],
      ['core.v', 6],
      ['tests/tb.v', 2],
    ],
  )
  assert.deepEqual(marked(rows[0]), ['clk', 'CLK'])
  assert.equal(joined(rows[0]), 'wire clk; // CLK')
  assert.equal(truncated, false)
  assert.deepEqual(findText(files, 'CLK', { role: 'tb' }).rows, [rows[3]])
  assert.equal(findText(files, 'CLK', { role: 'data' }).rows.length, 0)
  files[1].text = 'unsaved: clk'
  assert.equal(findText(files, 'CLK', { role: 'data' }).rows[0].file, 'data.hex')
})

test('Verilog boundaries, Unicode and escaped punctuation preserve literal offsets and case', () => {
  const files = [
    source(
      'clk; aclk clk2 clk_n $clk clk$other dut.clk[3] CLK\n$display("clk")\nİ 故障 🔧 A[2] a[2]\n.[](){}+*?^$|\\',
    ),
  ]
  const exact = findText(files, 'clk', { wholeWord: true, caseSensitive: true })
  assert.deepEqual(marked(exact.rows[0]), ['clk', 'clk'])
  assert.deepEqual(marked(findText(files, 'clk', { wholeWord: true }).rows[0]), ['clk', 'clk', 'CLK'])
  assert.equal(findText(files, 'display', { wholeWord: true }).rows.length, 0)
  assert.equal(findText(files, '$display', { wholeWord: true }).rows[0].line, 2)
  assert.deepEqual(marked(findText(files, 'a[2]').rows[0]), ['A[2]', 'a[2]'])
  assert.deepEqual(marked(findText(files, '故障 🔧').rows[0]), ['故障 🔧'])
  const punctuation = '.[](){}+*?^$|\\'
  assert.deepEqual(marked(findText(files, punctuation).rows[0]), [punctuation])
  assert.equal(findText(files, '.*').rows.length, 0)
  assert.equal(findText(files, ' clk ').rows.length, 0)
  assert.equal(findText(files, '').rows.length, 0)
})

test('bounded results do not hide whether an additional line exists, even in the next file', () => {
  const n = FIND_LIMITS.rows
  const many = source('x\n'.repeat(n))
  assert.equal(findText([many], 'x').truncated, false)
  const capped = findText([many, source('x', 'other.v')], 'x')
  assert.ok(capped.truncated)
  assert.equal(capped.rows.length, n)
  assert.equal(capped.groups.length, 1)
  assert.equal(capped.rows.at(-1)?.line, n)
  assert.equal(findText([many], 'x\ny').problem, 'query')
  assert.equal(findText([many], 'x'.repeat(FIND_LIMITS.query + 1)).problem, 'query')
})

test('limits bound draft size and highlighted context without splitting surrogate pairs', () => {
  const huge = source('a'.repeat(MAX_PROJECT_BYTES))
  const { rows } = findText([huge], 'a')
  assert.equal(rows.length, 1)
  assert.equal(marked(rows[0]).length, FIND_LIMITS.marks)
  assert.ok(joined(rows[0]).endsWith('…'))
  assert.equal(findText([huge, source('z')], 'a').problem, 'size')
  const left = 'x'.repeat(FIND_LIMITS.left - 1),
    right = 'y'.repeat(FIND_LIMITS.right - 1)
  const block = source('start 🌊' + left + 'FLAG' + right + '🌊 end')
  assert.equal(joined(findText([block], 'FLAG').rows[0]), '…🌊' + left + 'FLAG' + right + '🌊…')
  const deep = source('\n'.repeat(MAX_PROJECT_BYTES - 1) + 'z')
  assert.equal(findText([deep], 'z').rows[0].line, MAX_PROJECT_BYTES)
})
