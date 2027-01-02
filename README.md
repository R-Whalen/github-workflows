# github-workflows

GitHub Actions shared by my repositories: release checks, project set-up, dependency audits and health checks. This repo is public because public repositories can't call workflows in a private one. It holds no secrets.

## The release strategy

1. The version lives in one file and follows SemVer. Each version has a note in `release-notes/v<version>.md`, headed `# Release v<version>`, with the sections Summary, Added, Changed, Fixed and Impact.
2. Work goes through pull requests. Several can share a `release/*` or `hotfix/*` branch and its version.
3. Only a `release/*` or `hotfix/*` branch can be merged into the main branch (the default branch unless you name another). A pull request into it from any other branch fails the check.
4. A pull request into the main branch needs a higher version, unless it only touches exempt paths.
5. Merging to the main branch creates the tag and the GitHub Release. Nobody creates them by hand.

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
    uses: R-Whalen/github-workflows/.github/workflows/validate-release.yml@<commit SHA> # v2.0.0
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
    uses: R-Whalen/github-workflows/.github/workflows/publish-release.yml@<commit SHA> # v2.0.0
```

Replace `<commit SHA>` with the full commit of the release you want. A tag can be moved to other code, and a commit cannot. Dependabot updates the SHA and the comment together. Everything a workflow here uses comes from the same commit, so one pin covers it all.

The version and note inputs are shared by both workflows, so pass the same values to each. The two branch inputs belong to `validate-release.yml`.

| Input | Default | Purpose |
|---|---|---|
| `main-branch` | the repository's default branch | The branch only release branches may be merged into. Set it when production is not the default branch (`validate-release.yml` only) |
| `release-branch-prefixes` | `release/` and `hotfix/` | Head branches allowed to merge into the main branch: name prefixes, one per line (`validate-release.yml` only) |
| `version-file` | `package.json` | JSON file with a top-level `version`, or a plain text file (any other extension) holding only the version. `package-lock.json` is checked too when this is `package.json` |
| `notes-dir` | `release-notes` | Folder of release notes |
| `exempt-paths` | release notes, `.github/`, Markdown | Paths that can change without a new version: one case-insensitive regular expression per line |

## Upgrading from v1

v2 adds the branch rule above and turns it on for everyone. A caller that passes with v1 can fail with v2 if it merges feature or bugfix branches straight into its main branch. Before pinning a v2 commit, or merging a Dependabot pull request that does:

1. Cut a `release/<version>` branch from the main branch, with the version bump and an empty release note.
2. Open each piece of work as a pull request into that release branch.
3. Open one pull request from the release branch into the main branch. That is the only one the rule allows.

Dependency bots open pull requests straight into the main branch, so they fail the rule. Change such a pull request's base to the open release branch before merging it.

Callers at `@v1`, or pinned to a v1 commit, keep working and are not changed by this release.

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
- uses: R-Whalen/github-workflows/actions/setup-node-project@<commit SHA> # v2.0.0
  with:
    package-manager: pnpm
```

Jobs that hold production secrets, such as database migrations and backups, stay in the repository that owns them.

## Make it binding

A failing check only blocks a merge if the branch requires it. In the repository's branch protection, require pull requests and the check named `validate / validate`; that one check covers both the version rules and the branch rule. Private repositories need a paid GitHub plan for that. Without it, the check only reports.

## Changing this repo

- Run `npm test`.
- Callers pin a commit. The major tag, such as `@v2`, also moves with each release of that version. Release a new major version for anything that could fail a caller that passes today.
- Workflows here refer to this repository's own actions with `$/`, which means the commit that is running. A pull request therefore tests its own version of the release rules.
