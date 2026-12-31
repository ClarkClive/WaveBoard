import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { patternLink, sharedPulse } from '../src/pulse/link.ts'
import { readPattern, presets } from '../src/pulse/pattern.ts'
import { archive, unpack } from '../src/studio/project.ts'
import { pulseLab } from '../src/pulse/index.ts'
import { readScene, sceneQuery, initialScene } from '../src/discover/harbor.ts'
test('shared patterns can only change note bytes and tempo in a pristine template', () => {
  for (const preset of presets) {
    const link = new URL(patternLink(preset.words, 155), 'https://example.test/')
    assert.equal(link.search, '?lab=pulse')
    const draft = unpack(archive(sharedPulse(link.hash)!))
    assert.equal(draft.pulseBpm, 155)
    assert.deepEqual(readPattern(draft.files[1].text), preset.words)
    assert.deepEqual(
      draft.files.filter((f) => f.role !== 'data'),
      pulseLab.design.files.filter((f) => f.role !== 'data'),
    )
  }
  for (const frag of [
    '#p1=120-abc',
    '#p1=120-' + 'FFC0'.repeat(16),
    '#p1=12-' + '3050'.repeat(16),
    '#p1=181-' + '3020'.repeat(16),
    '#p1=120-' + '3020'.repeat(16) + '&x=bad',
  ])
    assert.equal(sharedPulse(frag), undefined)
})
test('invalid VGA links fall back to a supported coordinate and lighting preset', () => {
  for (const value of ['9,1,2,3', '3,2,96,12', '1,1,12,54', '-1,0,0,0', '1,2,3', '3,3,3,3']) {
    assert.deepEqual(readScene(new URL('https://example.test/?scene=' + value)), initialScene)
  }
  const valid = { mode: 3, frame: 2, x: 95, y: 53 }
  assert.deepEqual(readScene(new URL('https://example.test/?scene=' + sceneQuery(valid))), valid)
})
