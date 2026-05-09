import { appendFileSync, existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { spawnSync } from 'child_process'

function ghTrim(name, fallback = '') {
  return (process.env[name] ?? fallback).trim()
}

function ghTruthy(name) {
  const raw = process.env[name]
  if (raw == null || raw === '') return false
  const v = raw.trim().toLowerCase()
  if (v === '0' || v === 'false' || v === 'no') return false
  return v === '1' || v === 'true' || v === 'yes'
}

function runGit(args, cwd = ghTrim('GITHUB_WORKSPACE', process.cwd())) {
  const r = spawnSync('git', args, { cwd, env: process.env, encoding: 'utf8' })
  return r
}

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

async function main() {
  const commit = ghTruthy('HTML_COMMIT')
  const openPr = ghTruthy('HTML_OPEN_PR')

  if (!commit && !openPr) {
    console.log('git.mjs: no HTML_COMMIT / HTML_OPEN_PR — skipping.')
    return
  }

  const repoRoot = ghTrim('GITHUB_WORKSPACE', process.cwd())
  const pathsFile = join(repoRoot, '.polylingo-html-commit-paths.txt')
  if (!existsSync(pathsFile)) {
    console.log('git.mjs: no paths file — nothing to commit.')
    return
  }

  const pathsRaw = readFileSync(pathsFile, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

  if (!pathsRaw.length) {
    console.log('git.mjs: empty paths — skipping.')
    return
  }

  const botName = 'github-actions[bot]'
  const botEmail = '41898282+github-actions[bot]@users.noreply.github.com'

  let r = runGit(['config', 'user.name', botName], repoRoot)
  if (r.status !== 0) throw new Error(r.stderr || 'git config user.name failed')
  r = runGit(['config', 'user.email', botEmail], repoRoot)
  if (r.status !== 0) throw new Error(r.stderr || 'git config user.email failed')

  for (const p of pathsRaw) {
    r = runGit(['add', '--', p], repoRoot)
    if (r.status !== 0) throw new Error(`git add ${p}: ${r.stderr}`)
  }

  r = runGit(['diff', '--staged', '--quiet'], repoRoot)
  if (r.status === 0) {
    console.log('git.mjs: no staged changes.')
    return
  }

  const message = ghTrim('HTML_COMMIT_MESSAGE', 'chore(i18n): sync html translations')
  const baseBranch = ghTrim('HTML_PR_BASE_BRANCH', 'main')
  const token = ghTrim('GITHUB_TOKEN')
  const repo = ghTrim('GITHUB_REPOSITORY')

  const headBranch = openPr
    ? `polylingo-html-${ghTrim('GITHUB_RUN_ID') || String(Date.now())}`
    : ''

  if (openPr && headBranch) {
    r = runGit(['checkout', '-b', headBranch], repoRoot)
    if (r.status !== 0) throw new Error(`git checkout -b: ${r.stderr}`)
  }

  r = runGit(['commit', '-m', message], repoRoot)
  if (r.status !== 0) throw new Error(`git commit: ${r.stderr}`)

  if (openPr) {
    r = runGit(['push', '--set-upstream', 'origin', headBranch], repoRoot)
    if (r.status !== 0) throw new Error(`git push: ${r.stderr}`)
    if (!token || !repo) throw new Error('GITHUB_TOKEN / GITHUB_REPOSITORY required for PR')
    const [owner, name] = repo.split('/')
    if (!owner || !name) throw new Error('Invalid GITHUB_REPOSITORY')

    const resp = await fetch(`https://api.github.com/repos/${owner}/${name}/pulls`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: message,
        head: headBranch,
        base: baseBranch,
        body:
          'Automated HTML translations from PolyLingo (`translate-action-html`). Review translated markup before merging.',
      }),
    })

    const json = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      console.error('GitHub API:', JSON.stringify(json))
      throw new Error(`pull request creation failed: HTTP ${resp.status}`)
    }
    console.log(`Opened PR #${json.number}: ${json.html_url}`)
    writeGithubOutput('pull_request_number', String(json.number ?? ''))
    writeGithubOutput('pull_request_url', json.html_url || '')
    return
  }

  r = runGit(['push'], repoRoot)
  if (r.status !== 0) throw new Error(`git push: ${r.stderr}`)
}

try {
  await main()
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}
