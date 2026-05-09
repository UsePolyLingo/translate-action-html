import { posix, relative, resolve } from 'path'

/**
 * @param {string} relPath path relative to source dir (posix slashes)
 * @param {string} locale
 * @param {'subdir' | 'suffix'} layout
 * @param {string} outputRootAbs absolute output root
 * @returns {string} absolute path to write
 */
export function computeOutputPath(relPath, locale, layout, outputRootAbs) {
  const relPosix = relPath.replace(/\\/g, '/')
  if (layout === 'suffix') {
    const d = posix.dirname(relPosix)
    const base = posix.basename(relPosix, posix.extname(relPosix))
    const ext = posix.extname(relPosix)
    const name = `${base}.${locale}${ext}`
    const segments = d === '.' || d === '' ? [name] : [...d.split('/'), name]
    return resolve(outputRootAbs, ...segments)
  }
  const segments = [locale, ...relPosix.split('/')]
  return resolve(outputRootAbs, ...segments)
}

/**
 * Make path relative to repo root using forward slashes (for git / outputs).
 * @param {string} repoRoot
 * @param {string} absolutePath
 */
export function toRepoRelative(repoRoot, absolutePath) {
  let rel = relative(repoRoot, absolutePath)
  rel = rel.replace(/\\/g, '/')
  return rel
}
