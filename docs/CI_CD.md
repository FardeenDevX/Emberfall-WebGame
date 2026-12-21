# EMBERFALL CI/CD

EMBERFALL uses GitHub Actions, Bun, and GitHub Pages.

## Local development

- Install dependencies: `bun install --frozen-lockfile`
- Start development server: `bun run dev`
- Run automated tests: `bun run test`
- Run TypeScript validation: `bun run lint`
- Build production version: `bun run build`

For a GitHub Pages build, set `GITHUB_PAGES=true` before running the build.

## Automated tests

The test script discovers all files matching `tests/*.test.ts`.
The current suite contains 48 automated tests across 13 test files.

Some headless tests intentionally skip external GLTF loading.
These messages do not indicate test failures when the final test summary reports zero failures.

## GitHub Actions

Workflow: `.github/workflows/deploy.yml`

| Event | Validation | Deployment |
|---|---|---|
| Feature branch push | Yes | No |
| Pull request into main | Yes | No |
| Push to main | Yes | Yes |
| Manual workflow run | Yes | No |

The pipeline installs dependencies using the Bun lockfile, runs tests,
checks TypeScript, and builds the application.

Only a successful push to `main` can deploy the Pages artifact.

## GitHub Pages setup

In repository Settings > Pages, set the deployment source to GitHub Actions.
The deployment workflow uses the `github-pages` environment.

## Dependency updates

When dependencies change, run `bun install` and commit both `package.json`
and `bun.lock`.

Do not commit the generated `dist/` directory.
