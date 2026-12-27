// Pure release rules. No filesystem or git access: ../validate.mjs gathers the inputs.

export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const SECTIONS = ['Summary', 'Added', 'Changed', 'Fixed', 'Impact']

export const compareVersions = (a, b) => {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number))
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

/**
 * @param {object} input
 * @param {unknown} input.version version read from the version file
 * @param {string} input.versionFile
 * @param {string} input.notesDir
 * @param {object | null} [input.lock] parsed package-lock.json, or null when it doesn't apply
 * @param {string | null} [input.notes] release note text, or null when the file is missing
 * @param {boolean} [input.tagExists]
 * @param {RegExp[]} [input.exempt] paths that can change without a new version
 * @param {{ ref: string, version: string, changedFiles: string[] } | null} [input.base] what to compare with
 * @returns {string[]} one message per problem
 */
export function validateRelease({ version, versionFile, notesDir, lock = null, notes = null, tagExists = false, exempt = [], base = null }) {
  if (typeof version !== 'string' || !SEMVER.test(version)) {
    return [`${versionFile} version "${version}" is not valid SemVer (MAJOR.MINOR.PATCH).`]
  }

  const errors = []
  const tag = `v${version}`
  const notePath = `${notesDir}/${tag}.md`

  if (lock && (lock.version !== version || lock.packages?.['']?.version !== version)) {
    errors.push(`package-lock.json version does not match ${versionFile} (${version}). Run: npm install --package-lock-only`)
  }

  if (notes === null) {
    errors.push(`Missing release note ${notePath}. Create it to match ${versionFile} version ${version}.`)
  } else {
    const lines = notes.split(/\r?\n/).map((line) => line.trimEnd())
    if (!lines.includes(`# Release ${tag}`)) errors.push(`${notePath} must contain the heading "# Release ${tag}".`)
    for (const section of SECTIONS) {
      if (!lines.includes(`## ${section}`)) errors.push(`${notePath} is missing the "## ${section}" section.`)
    }
  }

  // An unchanged version is allowed to have a tag: the change may not need a release.
  if (tagExists && base?.version !== version) {
    errors.push(`Duplicate version: tag ${tag} already exists. Bump the version in ${versionFile}.`)
  }

  if (base && SEMVER.test(base.version)) {
    const difference = compareVersions(version, base.version)
    const needsRelease = base.changedFiles.filter((file) => !exempt.some((pattern) => pattern.test(file)))
    if (difference < 0) {
      errors.push(`Version ${version} is lower than ${base.ref} (${base.version}).`)
    } else if (difference === 0 && needsRelease.length) {
      errors.push(`Files that need a release changed, but version ${version} is not greater than ${base.ref} (${base.version}). First of them: ${needsRelease[0]}`)
    }
  }

  return errors
}
