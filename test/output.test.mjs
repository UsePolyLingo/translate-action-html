import assert from 'node:assert/strict'
import { computeOutputPath, toRepoRelative } from '../src/output.mjs'
import { resolve } from 'path'

const root = resolve('/repo')
const sourceRoot = resolve('/repo/_site')

assert.equal(
  computeOutputPath('index.html', 'fr', 'subdir', sourceRoot),
  resolve('/repo/_site/fr/index.html'),
)
assert.equal(
  computeOutputPath('about/index.html', 'de', 'subdir', sourceRoot),
  resolve('/repo/_site/de/about/index.html'),
)

assert.equal(
  computeOutputPath('index.html', 'fr', 'suffix', sourceRoot),
  resolve('/repo/_site/index.fr.html'),
)
assert.equal(
  computeOutputPath('about/index.html', 'ja', 'suffix', sourceRoot),
  resolve('/repo/_site/about/index.ja.html'),
)

assert.equal(toRepoRelative(root, resolve('/repo/foo/bar.html')), 'foo/bar.html')

console.log('output.test.mjs: OK')
