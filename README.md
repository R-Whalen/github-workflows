# github-workflows

GitHub Actions shared by my repositories: release checks, project set-up, dependency audits and health checks. This repo is public because public repositories can't call workflows in a private one. It holds no secrets.

## The release strategy

1. The version lives in one file and follows SemVer. Each version has a note in `release-notes/v<version>.md`, headed `# Release v<version>`, with the sections Summary, Added, Changed, Fixed and Impact.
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
    uses: R-Whalen/github-workflows/.github/workflows/validate-release.yml@<commit SHA> # v1.0.1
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
    uses: R-Whalen/github-workflows/.github/workflows/publish-release.yml@<commit SHA> # v1.0.1
```

Replace `<commit SHA>` with the full commit of the release you want. A tag can be moved to other code, and a commit cannot. Dependabot updates the SHA and the comment together. Everything a workflow here uses comes from the same commit, so one pin covers it all.

Both take the same inputs. Pass the same values to each.

| Input | Default | Purpose |
|---|---|---|
| `version-file` | `package.json` | JSON file with a top-level `version`, or a plain text file (any other extension) holding only the version. `package-lock.json` is checked too when this is `package.json` |
| `notes-dir` | `release-notes` | Folder of release notes |
| `exempt-paths` | release notes, `.github/`, Markdown | Paths that can change without a new version: one case-insensitive regular expression per line |

## Other building blocks

| Path | Kind | What it does |
|---|---|---|
| `.github/workflows/health-check.yml` | Reusable workflow | Fails when `url` doesn't answer 200 twice in a row, a minute apart |
| `actions/setup-node-project` | Action | Installs Node and the locked dependencies. Inputs: `package-manager` (`npm` or `pnpm`), `node-version-file`, `install` |
| `actions/setup-uv-project` | Action | Installs uv and the locked Python dependencies. Input: `working-directory` |
| `actions/setup-playwright` | Action | Installs and caches the browsers for the project's Playwright version. Inputs: `browsers`, `working-directory` |
| `actions/audit-npm` | Action | Fails on vulnerable runtime dependencies. Input: `level` |

Use an action as a step, after checking out:

```yaml
- uses: R-Whalen/github-workflows/actions/setup-node-project@<commit SHA> # v1.0.1
  with:
    package-manager: pnpm
```

Jobs that hold production secrets, such as database migrations and backups, stay in the repository that owns them.

## Make it binding

A failing check only blocks a merge if the branch requires it. In the repository's branch protection, require pull requests and the check named `validate / validate`. Private repositories need a paid GitHub plan for that. Without it, the check only reports.

## Changing this repo

- Run `npm test`.
- Callers pin a commit. `@v1` also moves with each 1.x release. Release a new major version for anything that could fail a caller that passes today.
- Workflows here refer to this repository's own actions with `$/`, which means the commit that is running. A pull request therefore tests its own version of the release rules.
