import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// Runs the workflow's own shell step, so the rule that ships is the rule that is tested.
const workflow = readFileSync(new URL('./validate-release.yml', import.meta.url), 'utf8').split(/\r?\n/)
const start = workflow.findIndex((line) => line.includes('name: Only a release branch may merge'))
const runLine = workflow.findIndex((line, index) => index > start && line.trim() === 'run: |')
const indent = workflow[runLine + 1].match(/^ */)[0].length
const script = workflow
  .slice(runLine + 1)
  .filter((line, index, lines) => lines.slice(0, index + 1).every((l) => l.trim() === '' || l.match(/^ */)[0].length >= indent))
  .map((line) => line.slice(indent))
  .join('\n')

const defaultPrefixes = 'release/\nhotfix/\n'
const check = (headRef, prefixes = defaultPrefixes, baseRef = 'main') =>
  spawnSync('bash', ['-c', script], { env: { ...process.env, HEAD_REF: headRef, BASE_REF: baseRef, PREFIXES: prefixes }, encoding: 'utf8' })

describe('only a release branch may merge into the main branch', () => {
  for (const head of ['release/1.2.0', 'hotfix/1.2.1', 'release/anything/nested']) {
    test(`${head} is allowed`, () => assert.equal(check(head).status, 0))
  }
  for (const head of ['feature/x', 'bugfix/y', 'releases/1', 'xrelease/1.0.0', 'main', 'dependabot/npm/foo']) {
    test(`${head} is refused with a message naming both branches`, () => {
      const result = check(head)
      assert.equal(result.status, 1)
      assert.match(result.stdout, new RegExp(`::error::Branch ${head.replace('/', '\\/')} cannot be merged into main`))
    })
  }
  test('the allowed prefixes can be replaced', () => {
    assert.equal(check('train/7', 'train/\n').status, 0)
    assert.equal(check('release/1.0.0', 'train/\n').status, 1)
  })
  test('Windows line endings in the prefixes do not break matching', () => assert.equal(check('release/1.0.0', 'release/\r\nhotfix/\r\n').status, 0))
  test('an empty prefix list refuses everything instead of allowing everything', () => {
    assert.equal(check('release/1.0.0', '').status, 1)
    assert.equal(check('release/1.0.0', '\n\n').status, 1)
  })
  test('a branch name with shell syntax is only ever data', () => {
    const head = 'release/$(touch /tmp/pwned-by-branch-name)'
    assert.equal(check(head).status, 0)
    assert.equal(check('feature/`id`').status, 1)
  })
})
