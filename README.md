# PolyLingo Translate HTML — GitHub Action

Official **[GitHub Action](https://github.com/UsePolyLingo/translate-action-html)** for translating **HTML** files with PolyLingo’s **`format: html`** pipeline — tags and attributes stay intact; only visible text is translated.

- Scan with **`fast-glob`** (default `**/*.html`), configurable excludes (`vendor/**`, Jekyll fragments, etc.).
- **`subdir`** or **`suffix`** output layouts for translated copies.
- **Delta mode** — `.polylingo-html-baseline.json` stores SHA-256 hashes of source HTML under `source_dir`; unchanged files skip API calls.
- **`jobs`** API optional via **`use_jobs_api`** for very large documents.

Uses the [`polylingo`](https://www.npmjs.com/package/polylingo) npm SDK (`translate()` or `jobs.translate()`).

## Required workflow permissions

| Mode | Permissions |
|------|-------------|
| Translate only | (none beyond checkout) |
| **`commit: true`** | `contents: write` |
| **`open_pr: true`** | `contents: write`, `pull-requests: write` |

Example:

```yaml
permissions:
  contents: write
  pull-requests: write   # only if open_pr: true
```

## Inputs

| Input | Required | Default | Description |
|-------|----------|---------|-------------|
| `api_key` | yes | — | PolyLingo API key (use `${{ secrets.POLYLINGO_API_KEY }}`). |
| `api_url` | no | _(production)_ | Override API base URL (must include `/v1`). |
| `source_dir` | no | `.` | Directory to scan (relative to repo root). |
| `source_locale` | no | `en` | Source language sent to the API. |
| `locales` | yes | — | Comma-separated target codes (e.g. `fr,de,ja`). |
| `glob` | no | `**/*.html` | Glob pattern relative to `source_dir`. |
| `exclude` | no | _(empty)_ | Comma-separated ignore globs (e.g. `_layouts/**,_includes/**,vendor/**`). |
| `output_layout` | no | `subdir` | `subdir` or `suffix`. |
| `output_dir` | no | same as `source_dir` | Root for translated HTML (relative to repo root). |
| `model` | no | `standard` | `standard` or `advanced`. |
| `locale_concurrency` | no | `3` | Max **source files** translated in parallel (each request already covers all locales). |
| `delta` | no | `true` | Only retranslate files whose content hash changed. |
| `use_jobs_api` | no | `false` | Use `jobs.translate()` instead of `translate()`. |
| `jobs_timeout` | no | `1200` | Jobs polling timeout in **seconds** when `use_jobs_api` is true. |
| `commit` | no | `false` | Commit and push on the **current** branch. |
| `commit_message` | no | `chore(i18n): sync html translations` | Commit / PR title. |
| `open_pr` | no | `false` | Create a branch, push, open PR to `pr_base_branch`. |
| `pr_base_branch` | no | `main` | PR base branch. |
| `fail_on_error` | no | `true` | Fail the step if any file fails to translate. |

## Outputs

| Output | Description |
|--------|-------------|
| `files_translated` | Newline-separated paths relative to `source_dir` translated this run. |
| `files_written` | Newline-separated repo-relative paths written (outputs + baseline). |
| `locales_translated` | Comma-separated target locales for this run. |
| `tokens_used` | Sum of `total_tokens` from API responses. |
| `skipped_files` | Newline-separated paths skipped/failed when `fail_on_error` is `false`. |

## Output layouts

### `subdir` (default)

Mirrors structure under each locale:

```
index.html           →  fr/index.html, de/index.html
about/index.html    →  fr/about/index.html, de/about/index.html
```

Paths are written under **`output_dir`** (defaults to `source_dir`).

### `suffix`

Same tree, locale before extension:

```
index.html           →  index.fr.html, index.de.html
about/index.html     →  about/index.fr.html, about/index.de.html
```

## Delta baseline

- File: **`<source_dir>/.polylingo-html-baseline.json`**
- JSON: `{ "version": 1, "files": { "relative/path.html": "<sha256>" } }`
- Commit this file with your translations so CI only sends **changed** HTML to the API.

## Exclude patterns (recommended)

Static sites / Node:

```yaml
exclude: vendor/**,node_modules/**
```

Jekyll source trees (if scanning paths that contain layouts):

```yaml
exclude: _layouts/**,_includes/**
```

## Workflow examples

See [`examples/`](examples/):

- [`static-site.yml`](examples/static-site.yml) — `_site`, commit to main  
- [`jekyll.yml`](examples/jekyll.yml) — PR workflow  
- [`docs-site.yml`](examples/docs-site.yml) — Sphinx-style HTML + jobs API  

Minimal snippet:

```yaml
- uses: UsePolyLingo/translate-action-html@v1
  with:
    api_key: ${{ secrets.POLYLINGO_API_KEY }}
    source_dir: _site
    source_locale: en
    locales: fr,de,es,ja
    delta: 'true'
    commit: 'true'
```

## Self-hosted / staging API

Set `api_url` to your deployment base including `/v1`, e.g. `https://api.example.com/v1`.

## Local smoke test (dry run)

No API calls — writes copies identical to source into locale folders:

```bash
export HTML_REPO_ROOT="$(pwd)"
export HTML_SOURCE_DIR=./dist
export HTML_LOCALES=fr,de
export HTML_DELTA=false
export HTML_DRY_RUN=true
node src/index.mjs
```

(`HTML_DRY_RUN` is intended for development only.)

## License

MIT — see [LICENSE](LICENSE).
