import { appendFileSync } from 'fs'
import { runTranslateHtml } from './translate-html.mjs'

function writeGithubOutput(key, val) {
  const out = process.env.GITHUB_OUTPUT
  if (!out) return
  const s = val == null ? '' : String(val)
  if (s.includes('\n')) {
    appendFileSync(out, `${key}<<PL_OUT\n${s}\nPL_OUT\n`)
  } else {
    appendFileSync(out, `${key}=${s}\n`)
  }
}

const stats = await runTranslateHtml()

writeGithubOutput('files_translated', stats.files_translated ?? '')
writeGithubOutput('files_written', stats.files_written ?? '')
writeGithubOutput('locales_translated', stats.locales_translated ?? '')
writeGithubOutput('tokens_used', stats.tokens_used ?? '0')
writeGithubOutput('skipped_files', stats.skipped_files ?? '')

process.exit(typeof stats.exitCode === 'number' ? stats.exitCode : 1)
