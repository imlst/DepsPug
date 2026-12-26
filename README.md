# DepsPug – Dependencies Check

[![CI](https://github.com/imlst/DepsPug/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/imlst/DepsPug/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/imlst/DepsPug)](https://github.com/imlst/DepsPug/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/imlst/DepsPug/blob/main/LICENSE)

DepsPug checks installed dependencies against `package.json` and highlights missing packages and version mismatches in VS Code. It supports standalone projects and monorepos using **npm Workspaces** or **Yarn Workspaces**.

### Features

- Check `dependencies` and `devDependencies` against local and shared `node_modules` directories.
- Run checks automatically when VS Code starts, a `package.json` changes, the window regains focus, or the built-in Git extension detects a branch switch.
- Jump from a notification to the affected dependency. If several manifests have issues, select a `package.json` by path.
- Run `npm install` or `yarn install` at the project root from a notification or a Quick Fix.

### Status bar

The status bar shows when DepsPug is checking or installing dependencies. If any issues remain, click the count and select a package to open the corresponding line in `package.json`. The indicator disappears when all issues are resolved. It works even when notifications are disabled.

### Install a single package

Save `package.json`, place the cursor on an underlined version, and open Quick Fix (`⌘.` on macOS or `Ctrl+.` on Windows and Linux). Select **Install name@version**. This action supports exact versions and semver ranges. For local links and protocols such as `workspace:`, use the project-wide install action.

DepsPug rechecks the dependency before running the command in the directory containing the selected manifest.

- npm runs `npm install --no-save name@range`.
- Yarn runs `yarn add name@range` with `--dev` for `devDependencies`. At the root of a Yarn Classic monorepo, DepsPug adds `-W`.
- In a nested Yarn Classic workspace, DepsPug runs `yarn upgrade name` within the declared version range. This requires a `yarn.lock` file. In a new project, run `yarn install` first.

The command targets one package. The package manager may also install related dependencies or update the `node_modules` tree. Yarn may update the lockfile.

### Package manager selection

DepsPug checks the `depspug.packageManager` setting for each VS Code workspace folder. In `auto` mode, it first reads the `packageManager` field in the root `package.json`, such as `npm@10.8.2` or `yarn@4.0.0`. If the field is absent, DepsPug checks the project root for lockfiles.

| Files | Action |
| --- | --- |
| `package-lock.json` or `npm-shrinkwrap.json` | `npm install` |
| `yarn.lock` | `yarn install` |
| Lockfiles for both managers or neither | Choose a manager when you click **Install dependencies** |

DepsPug remembers your choice for each folder in the current workspace. It saves separate choices for conflicting and missing lockfiles. An explicit package manager or a lockfile that identifies a single manager takes precedence over a saved choice. To override detection, set the folder preference to `npm` or `yarn`. Installation starts only when you request it.

### Settings

| Setting | Description |
| --- | --- |
| `depspug.packageManager` | Choose `auto` (default), `npm`, or `yarn`. |
| `depspug.notify` | Show or hide notifications when dependency issues change. |
| `depspug.ignore` | Exclude matching `package.json` paths relative to the project root. |

### Requirements

- Use VS Code 1.101 or later. The extension runs on the Node.js runtime bundled with VS Code.
- Open a trusted folder with a `package.json` at its root.
- Use a project that installs dependencies in `node_modules`. Yarn Plug’n’Play is unsupported.
- To install dependencies, make sure `npm` or `yarn` is available in the VS Code terminal.
- In `auto` mode, DepsPug skips projects that declare an unsupported package manager. It also skips projects with pnpm or Bun lockfiles when the `packageManager` field is absent.
