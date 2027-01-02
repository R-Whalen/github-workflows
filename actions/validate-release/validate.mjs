// Configured through the environment, so workflow values never reach a shell command line.
//   VERSION_FILE  JSON file with a top-level "version", or a plain text file holding only the version
//   NOTES_DIR     folder of v<version>.md release notes
//   EXEMPT_PATHS  one regular expression per line
//   BASE_REF      ref to compare with. Empty: no comparison. "tag": the current version's own tag, if it exists
// Writes version, tag and is-new to GITHUB_OUTPUT.
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { SEMVER, validateRelease } from './lib/release.mjs'

const { VERSION_FILE = 'package.json', NOTES_DIR = 'release-notes', EXEMPT_PATHS = '', BASE_REF = '', GITHUB_OUTPUT } = process.env
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean)
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

const parseVersion = (text) => (VERSION_FILE.endsWith('.json') ? JSON.parse(text).version : text.trim())

const version = parseVersion(readFileSync(VERSION_FILE, 'utf8'))
const valid = typeof version === 'string' && SEMVER.test(version)
const tag = `v${version}`
const tagExists = valid && git('tag', '--list', tag) !== ''
const notePath = `${NOTES_DIR}/${tag}.md`

function versionAt(ref) {
  try {
    return parseVersion(git('show', `${ref}:${VERSION_FILE}`)) ?? ''
  } catch {
    return ''
  }
}

function compareWith(ref) {
  return { ref, version: versionAt(ref), changedFiles: lines(git('diff', '--name-only', '--no-renames', `${ref}...HEAD`)) }
}

const baseRef = BASE_REF === 'tag' ? (tagExists ? `refs/tags/${tag}` : '') : BASE_REF

const errors = validateRelease({
  version,
  versionFile: VERSION_FILE,
  notesDir: NOTES_DIR,
  lock: VERSION_FILE === 'package.json' && existsSync('package-lock.json') ? readJson('package-lock.json') : null,
  notes: existsSync(notePath) ? readFileSync(notePath, 'utf8') : null,
  tagExists,
  exempt: lines(EXEMPT_PATHS).map((pattern) => new RegExp(pattern, 'i')),
  base: valid && baseRef ? compareWith(baseRef) : null,
})

if (errors.length) {
  for (const error of errors) console.error(`::error::${error}`)
  process.exit(1)
}

const outputs = `version=${version}\ntag=${tag}\nis-new=${!tagExists}\n`
process.stdout.write(outputs)
if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, outputs)
