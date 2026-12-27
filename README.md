# github-workflows

Release checks shared by my repositories. This repo is public because public repositories can't call workflows in a private one. It holds no secrets.

## The release strategy

1. The version lives in one JSON file and follows SemVer. Each version has a note in `release-notes/v<version>.md`, headed `# Release v<version>`, with the sections Summary, Added, Changed, Fixed and Impact.
2. Work goes through pull requests. Several can share a `release/*` or `hotfix/*` branch and its version.
3. A pull request into the default branch needs a higher version, unless it only touches exempt paths.
4. Merging to the default branch creates the tag and the GitHub Release. Nobody creates them by hand.

## Use it

```yaml
# .github/workflows/release-validate.yml
name: Validate release
on:
  pull_request:
    branches: [main, 'release/**', 'hotfix/**']
permissions:
  contents: read
jobs:
  validate:
    uses: R-Whalen/github-workflows/.github/workflows/validate-release.yml@v1
```

```yaml
# .github/workflows/release.yml
name: Release
on:
  push:
    branches: [main]
permissions:
  contents: write
jobs:
  release:
    uses: R-Whalen/github-workflows/.github/workflows/publish-release.yml@v1
```

Both take the same inputs. Pass the same values to each.

| Input | Default | Purpose |
|---|---|---|
| `version-file` | `package.json` | JSON file with a top-level `version`. `package-lock.json` is checked too when this is `package.json` |
| `notes-dir` | `release-notes` | Folder of release notes |
| `exempt-paths` | release notes, `.github/`, Markdown | Paths that can change without a new version: one case-insensitive regular expression per line |

## Make it binding

A failing check only blocks a merge if the branch requires it. In the repository's branch protection, require pull requests and the check named `validate / validate`. Private repositories need a paid GitHub plan for that. Without it, the check only reports.

## Changing this repo

- Run `npm test`.
- Callers use `@v1`, which moves with each 1.x release. Release a new major version for anything that could fail a caller that passes today.
- The reusable workflows load the validator at `@v1`, so a pull request here tests new rules through `npm test`, not through its own `validate` check.
