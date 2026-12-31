import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shareUrl } from '../src/shareUrl.ts'
import { readScene, sceneQuery } from '../src/discover/harbor.ts'
import { patternLink, sharedPulse } from '../src/pulse/link.ts'
import { presets, readPattern } from '../src/pulse/pattern.ts'

function page(URL: string, portable = false) {
  return {
    URL,
    querySelector: (selector: string) =>
      portable && selector === 'meta[name="waveboard-portable"]' ? {} : null,
  }
}

test('only the portable meta tag selects Pages, including when a custom port is used', () => {
  const query = '?scene=3,2,95,53'
  for (const url of [
    'http://127.0.0.1:4178/',
    'http://127.0.0.1:58720/index.html?view=studio#private',
  ]) {
    const share = shareUrl(query, page(url, true))
    assert.deepEqual(share, { portable: true, href: 'https://clarkclive.github.io/WaveBoard/' + query })
    const scene = readScene(new URL(share.href))
    assert.deepEqual(scene, { mode: 3, frame: 2, x: 95, y: 53 })
    assert.equal('?scene=' + sceneQuery(scene), query)
  }
})

test('a shared Pulse pattern retains the tempo and notes without the local page parameters', () => {
  const words = presets[1].words
  const query = patternLink(words, 137)
  const share = shareUrl(query, page('http://127.0.0.1:4180/?view=studio&resume=private#old', true))
  assert.equal(share.href, 'https://clarkclive.github.io/WaveBoard/' + query)
  const url = new URL(share.href)
  assert.equal(url.search, '?lab=pulse')
  const mix = sharedPulse(url.hash)!
  assert.equal(mix.pulseBpm, 137)
  assert.deepEqual(readPattern(mix.files.find((f) => f.name === 'pattern.hex')!.text), words)
})

test('unmarked development and self-hosted builds keep their original base and discard unrelated state', () => {
  for (const base of [
    'http://127.0.0.1:4178/',
    'https://example.test/courses/board/',
    'https://clarkclive.github.io/WaveBoard/',
  ]) {
    const current = page(base + 'index.html?view=studio&resume=private#old')
    for (const query of ['?scene=1,0,12,0', patternLink(presets[0].words, 120)]) {
      assert.deepEqual(shareUrl(query, current), { portable: false, href: base + query })
    }
  }
})
