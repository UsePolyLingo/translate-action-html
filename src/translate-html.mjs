import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'
import fg from 'fast-glob'
import { sha256 } from 'js-sha256'
import PolyLingo from 'polylingo'
import { withRetry } from './errors.mjs'
import { computeOutputPath, toRepoRelative } from './output.mjs'

export const BASELINE_NAME = '.polylingo-html-baseline.json'
export const COMMIT_PATHS_FILE = '.polylingo-html-commit-paths.txt'

function envStr(name, defaultVal = '') {
  return (process.env[name] ?? defaultVal).trim()
}

function envTruthy(name, defaultTrue = false) {
  const raw = process.env[name]
  if (raw == null || raw === '') return defaultTrue
  const v = raw.trim().toLowerCase()
  if (v === '0' || v === 'false' || v === 'no') return false
  return v === '1' || v === 'true' || v === 'yes'
}

function parseListComma(s) {
  return s.split(',').map((x) => x.trim()).filter(Boolean)
}

/**
 * @returns {Promise<Record<string, string | number>>}
 */
export async function runTranslateHtml() {
  const repoRoot = resolve(envStr('HTML_REPO_ROOT', process.env.GITHUB_WORKSPACE || process.cwd()))
  const sourceDirRel = envStr('HTML_SOURCE_DIR', '.')
  const sourceDirAbs = resolve(repoRoot, sourceDirRel)
  const outputDirRel = envStr('HTML_OUTPUT_DIR', '') || sourceDirRel
  const outputRootAbs = resolve(repoRoot, outputDirRel)

  const localesStr = envStr('HTML_LOCALES')
  if (!localesStr) {
    console.error('translate-action-html: HTML_LOCALES is required.')
    return {
      exitCode: 1,
      files_translated: '',
      files_written: '',
      locales_translated: '',
      tokens_used: '0',
      skipped_files: '',
    }
  }
  const targets = parseListComma(localesStr)
  const sourceLocale = envStr('HTML_SOURCE_LOCALE', 'en')
  const globPattern = envStr('HTML_GLOB', '**/*.html')
  const excludeRaw = envStr('HTML_EXCLUDE', '')
  const excludePatterns = excludeRaw ? parseListComma(excludeRaw) : []
  const layout = envStr('HTML_OUTPUT_LAYOUT', 'subdir') === 'suffix' ? 'suffix' : 'subdir'
  const model = /** @type {'standard' | 'advanced'} */ (
    envStr('HTML_MODEL', 'standard') === 'advanced' ? 'advanced' : 'standard'
  )
  const concurrency = Math.max(1, parseInt(envStr('HTML_LOCALE_CONCURRENCY', '3'), 10) || 3)
  const deltaEnabled = envTruthy('HTML_DELTA', true)
  const useJobs = envTruthy('HTML_USE_JOBS_API', false)
  const jobsTimeoutSec = Math.max(1, parseInt(envStr('HTML_JOBS_TIMEOUT', '1200'), 10) || 1200)
  const failOnError = envTruthy('HTML_FAIL_ON_ERROR', true)
  const dryRun = envTruthy('HTML_DRY_RUN', false)

  const apiKey = envStr('HTML_API_KEY') || envStr('POLYLINGO_API_KEY')
  if (!apiKey && !dryRun) {
    console.error('translate-action-html: HTML_API_KEY (or POLYLINGO_API_KEY) is required.')
    return {
      exitCode: 1,
      files_translated: '',
      files_written: '',
      locales_translated: '',
      tokens_used: '0',
      skipped_files: '',
    }
  }

  let apiUrl = envStr('HTML_API_URL') || envStr('POLYLINGO_API_URL')
  if (apiUrl) apiUrl = apiUrl.replace(/\/$/, '')

  /** @type {InstanceType<typeof PolyLingo> | null} */
  let client = null
  if (!dryRun) {
    client = new PolyLingo({
      apiKey,
      ...(apiUrl ? { baseURL: apiUrl } : {}),
    })
  }

  const baselinePath = join(sourceDirAbs, BASELINE_NAME)
  /** @type {{ version: number, files: Record<string, string> }} */
  let baseline = { version: 1, files: {} }
  if (existsSync(baselinePath)) {
    try {
      const parsed = JSON.parse(readFileSync(baselinePath, 'utf8'))
      baseline.version = typeof parsed.version === 'number' ? parsed.version : 1
      baseline.files =
        parsed.files && typeof parsed.files === 'object' ? { ...parsed.files } : {}
    } catch {
      baseline = { version: 1, files: {} }
    }
  }

  const entries = await fg(globPattern, {
    cwd: sourceDirAbs,
    onlyFiles: true,
    dot: false,
    ignore: [...excludePatterns, BASELINE_NAME, COMMIT_PATHS_FILE],
  })

  /** @type {{ rel: string, hash: string, content: string }[]} */
  const needsTranslate = []
  for (const rel of entries) {
    const abs = resolve(sourceDirAbs, rel)
    const content = readFileSync(abs, 'utf8')
    const hash = sha256(content)
    const relPosix = rel.replace(/\\/g, '/')
    if (deltaEnabled && baseline.files[relPosix] === hash) {
      continue
    }
    needsTranslate.push({ rel: relPosix, hash, content })
  }

  const filesTranslated = []
  const filesWritten = []
  const skippedFiles = []
  let tokensUsed = 0

  async function translateOne(item) {
    const { rel, hash, content } = item
    const dryTranslations = Object.fromEntries(targets.map((t) => [t, content]))
    const dryUsage = {
      total_tokens: 0,
      input_tokens: 0,
      output_tokens: 0,
      model: 'dry-run',
    }

    /** @type {{ translations: Record<string,string>, usage?: { total_tokens?: number } }} */
    let result
    if (dryRun) {
      result = { translations: dryTranslations, usage: dryUsage }
    } else if (useJobs) {
      result = await withRetry(() =>
        /** @type {Promise<{ translations: Record<string,string>, usage?: { total_tokens?: number } }>} */ (
          client.jobs.translate({
            content,
            targets,
            format: 'html',
            source: sourceLocale,
            model,
            pollInterval: 5000,
            timeout: jobsTimeoutSec * 1000,
            onProgress: (pos) => {
              if (process.env.GITHUB_ACTIONS === 'true') {
                console.log(`[polylingo] ${rel} queue_position=${pos ?? 'n/a'}`)
              }
            },
          })
        ),
      )
    } else {
      result = await withRetry(() =>
        client.translate({
          content,
          targets,
          format: 'html',
          source: sourceLocale,
          model,
        }),
      )
    }

    const tt = result.usage?.total_tokens
    tokensUsed += typeof tt === 'number' ? tt : 0

    for (const locale of targets) {
      const htmlOut = result.translations[locale]
      if (htmlOut == null) throw new Error(`Missing translation for locale ${locale}`)
      const outAbs = computeOutputPath(rel, locale, layout, outputRootAbs)
      mkdirSync(dirname(outAbs), { recursive: true })
      writeFileSync(outAbs, htmlOut, 'utf8')
      filesWritten.push(toRepoRelative(repoRoot, outAbs))
    }

    baseline.files[rel] = hash
    filesTranslated.push(rel)
  }

  async function workerLoop(workerId, totalWorkers) {
    for (let idx = workerId; idx < needsTranslate.length; idx += totalWorkers) {
      const item = needsTranslate[idx]
      try {
        await translateOne(item)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        console.error(`translate-action-html: failed ${item.rel}: ${msg}`)
        skippedFiles.push(item.rel)
        if (failOnError) throw e
      }
    }
  }

  try {
    const workers = Math.min(failOnError ? 1 : concurrency, Math.max(1, needsTranslate.length))
    await Promise.all(Array.from({ length: workers }, (_, w) => workerLoop(w, workers)))

    if (needsTranslate.length > 0) {
      writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n', 'utf8')
      filesWritten.push(toRepoRelative(repoRoot, baselinePath))
    }

    const uniqWritten = [...new Set(filesWritten)]
    const pathsFile = join(repoRoot, COMMIT_PATHS_FILE)
    if (uniqWritten.length > 0) {
      writeFileSync(pathsFile, uniqWritten.join('\n') + '\n', 'utf8')
    }

    return {
      exitCode: 0,
      files_translated: filesTranslated.join('\n'),
      files_written: uniqWritten.join('\n'),
      locales_translated: targets.join(','),
      tokens_used: String(tokensUsed),
      skipped_files: skippedFiles.join('\n'),
    }
  } catch {
    return {
      exitCode: 1,
      files_translated: filesTranslated.join('\n'),
      files_written: [...new Set(filesWritten)].join('\n'),
      locales_translated: '',
      tokens_used: String(tokensUsed),
      skipped_files: skippedFiles.join('\n'),
    }
  }
}
