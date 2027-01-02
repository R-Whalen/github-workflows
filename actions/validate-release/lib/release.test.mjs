import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { compareVersions, validateRelease } from './release.mjs'

const SECTIONS = ['Summary', 'Added', 'Changed', 'Fixed', 'Impact']
const note = (tag, sections = SECTIONS) => [`# Release ${tag}`, ...sections.map((s) => `\n## ${s}\n`)].join('\n')
const lockFor = (version) => ({ version, packages: { '': { version } } })
const valid = { version: '2.5.0', versionFile: 'package.json', notesDir: 'release-notes', lock: lockFor('2.5.0'), notes: note('v2.5.0') }
const errorsFor = (changes) => validateRelease({ ...valid, ...changes })

describe('release metadata', () => {
  test('consistent metadata is accepted', () => assert.deepEqual(validateRelease(valid), []))
  test('a missing lockfile is fine', () => assert.deepEqual(errorsFor({ lock: null }), []))
  test('multi-digit versions are accepted', () => {
    assert.deepEqual(errorsFor({ version: '10.20.30', lock: lockFor('10.20.30'), notes: note('v10.20.30') }), [])
  })
  for (const version of ['2.5', 'v2.5.0', '02.5.0', '2.5.0-beta', 250, ['2.5.0'], undefined]) {
    test(`version ${JSON.stringify(version)} is rejected before anything else is checked`, () => {
      assert.deepEqual(errorsFor({ version, notes: null, tagExists: true }), [`package.json version "${version}" is not valid SemVer (MAJOR.MINOR.PATCH).`])
    })
  }
  const badLocks = [
    { version: '2.4.0', packages: { '': { version: '2.5.0' } } },
    { version: '2.5.0', packages: { '': { version: '2.4.0' } } },
    { version: '2.5.0', packages: {} },
    { version: '2.5.0' },
  ]
  for (const lock of badLocks) {
    test(`lockfile ${JSON.stringify(lock)} is reported as a mismatch`, () => {
      const errors = errorsFor({ lock })
      assert.equal(errors.length, 1)
      assert.match(errors[0], /package-lock\.json version does not match package\.json \(2\.5\.0\)/)
    })
  }
  test('a missing release note is reported with the path to create', () => {
    assert.deepEqual(errorsFor({ notes: null, notesDir: 'notes', versionFile: 'app.json' }), [
      'Missing release note notes/v2.5.0.md. Create it to match app.json version 2.5.0.',
    ])
  })
  for (const heading of ['# Release v2.4.0', '# v2.5.0', '# Release v2x5x0']) {
    test(`the note heading "${heading}" is rejected`, () => {
      assert.deepEqual(errorsFor({ notes: note('v2.5.0').replace('# Release v2.5.0', heading) }), [
        'release-notes/v2.5.0.md must contain the heading "# Release v2.5.0".',
      ])
    })
  }
  for (const missing of SECTIONS) {
    test(`the ${missing} section is required`, () => {
      assert.deepEqual(errorsFor({ notes: note('v2.5.0', SECTIONS.filter((s) => s !== missing)) }), [
        `release-notes/v2.5.0.md is missing the "## ${missing}" section.`,
      ])
    })
  }
  test('a section named mid-line or as a deeper heading does not count', () => {
    const notes = '# Release v2.5.0\n### Summary\nsee ## Added\n## Changed\n## Fixed\n## Impact\n'
    assert.equal(errorsFor({ notes }).length, 2)
  })
  test('notes with Windows line endings and trailing spaces are accepted', () => {
    assert.deepEqual(errorsFor({ notes: note('v2.5.0').replaceAll('\n', '  \r\n') }), [])
  })
  test('every problem is reported in one pass', () => {
    assert.equal(errorsFor({ lock: lockFor('1.0.0'), notes: null, tagExists: true }).length, 3)
  })
})

describe('comparison with the previous state', () => {
  const exempt = [/^docs\//, /\.md$/i]
  const against = (version, baseVersion, changedFiles, more = {}) =>
    errorsFor({ version, lock: null, notes: note(`v${version}`), exempt, base: { ref: 'main', version: baseVersion, changedFiles }, ...more })

  test('a file that needs a release requires a higher version', () => {
    const errors = against('2.5.0', '2.5.0', ['docs/a.txt', 'src/app.ts'])
    assert.equal(errors.length, 1)
    assert.match(errors[0], /2\.5\.0 is not greater than main \(2\.5\.0\).*src\/app\.ts/)
  })
  test('a higher version is accepted', () => assert.deepEqual(against('2.5.1', '2.5.0', ['src/app.ts']), []))
  test('a lower version is rejected even when only exempt files changed', () => {
    assert.match(against('2.4.9', '2.5.0', ['docs/a.txt'])[0], /2\.4\.9 is lower than main \(2\.5\.0\)/)
  })
  test('exempt files need no new version, even though the tag exists', () => {
    assert.deepEqual(against('2.5.0', '2.5.0', ['docs/a.txt', 'README.MD'], { tagExists: true }), [])
  })
  test('nothing changed needs no new version', () => assert.deepEqual(against('2.5.0', '2.5.0', []), []))
  test('moving to a version that is already tagged is rejected', () => {
    assert.deepEqual(against('2.5.0', '2.4.0', ['src/app.ts'], { tagExists: true }), [
      'Duplicate version: tag v2.5.0 already exists. Bump the version in package.json.',
    ])
  })
  test('a tagged version with nothing to compare with is rejected', () => assert.equal(errorsFor({ tagExists: true }).length, 1))
  test('a base with no usable version is not compared', () => assert.deepEqual(against('2.5.0', '', ['src/app.ts']), []))
})

describe('compareVersions', () => {
  const cases = [['2.10.0', '2.9.0', 1], ['2.5.1', '2.5.0', 1], ['3.0.0', '2.99.99', 1], ['2.5.0', '2.5.0', 0], ['1.9.9', '2.0.0', -1], ['2.5.0', '2.5.1', -1], ['2.4.9', '2.5.0', -1]]
  for (const [a, b, sign] of cases) test(`${a} against ${b} is ${sign}`, () => assert.equal(Math.sign(compareVersions(a, b)), sign))
})

test('the action script follows a release from new, to published, to needing a bump', () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-'))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd: dir, stdio: 'ignore' })
  const env = { ...process.env, VERSION_FILE: 'market.json', NOTES_DIR: 'notes', EXEMPT_PATHS: '^README\\.md$\n^docs/', BASE_REF: 'tag', GITHUB_OUTPUT: '' }
  const run = () => spawnSync(process.execPath, [resolve(import.meta.dirname, '../validate.mjs')], { cwd: dir, encoding: 'utf8', env })
  const commit = (path, text) => { writeFileSync(join(dir, path), text); git('add', '.'); git('commit', '-q', '-m', path) }
  try {
    mkdirSync(join(dir, 'notes'))
    git('init', '-q')
    writeFileSync(join(dir, 'market.json'), '{"version":"1.2.3"}')
    commit('notes/v1.2.3.md', note('v1.2.3'))
    assert.equal(run().stdout, 'version=1.2.3\ntag=v1.2.3\nis-new=true\n')

    git('tag', 'v1.2.3')
    commit('README.md', 'docs')
    assert.equal(run().stdout, 'version=1.2.3\ntag=v1.2.3\nis-new=false\n')

    commit('code.js', 'x')
    const unbumped = run()
    assert.equal(unbumped.status, 1)
    assert.match(unbumped.stderr, /^::error::Files that need a release changed/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the action script reads a plain text version file, in the working tree and at the base', () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-'))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd: dir, stdio: 'ignore' })
  const env = { ...process.env, VERSION_FILE: 'VERSION', NOTES_DIR: 'notes', EXEMPT_PATHS: '', BASE_REF: 'base', GITHUB_OUTPUT: '' }
  const run = () => spawnSync(process.execPath, [resolve(import.meta.dirname, '../validate.mjs')], { cwd: dir, encoding: 'utf8', env })
  try {
    mkdirSync(join(dir, 'notes'))
    git('init', '-q')
    writeFileSync(join(dir, 'VERSION'), '0.3.2\n')
    writeFileSync(join(dir, 'notes/v0.3.2.md'), note('v0.3.2'))
    git('add', '.')
    git('commit', '-q', '-m', 'base')
    git('branch', 'base')
    writeFileSync(join(dir, 'code.py'), 'x')
    git('add', '.')
    git('commit', '-q', '-m', 'code')
    assert.match(run().stderr, /version 0\.3\.2 is not greater than base \(0\.3\.2\)/)

    writeFileSync(join(dir, 'VERSION'), '0.3.3\n')
    writeFileSync(join(dir, 'notes/v0.3.3.md'), note('v0.3.3'))
    assert.equal(run().stdout, 'version=0.3.3\ntag=v0.3.3\nis-new=true\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
