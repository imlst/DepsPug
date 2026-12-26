# <img src="https://raw.githubusercontent.com/imlst/DepsPug/main/assets/icon.png" width="60" height="60" align="center" alt=""> DepsPug – Dependency Checker

[![CI](https://github.com/imlst/DepsPug/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/imlst/DepsPug/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/imlst/DepsPug)](https://github.com/imlst/DepsPug/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/imlst/DepsPug/blob/main/LICENSE)

**Switched branches and forgot to run `npm install` or `yarn install`?** DepsPug shows a VS Code notification when packages are missing or installed versions don’t match `package.json`. It works with npm and Yarn, including monorepos.

In the **Update dependencies** notification, click **package.json** to jump to the first issue or **npm install** / **yarn install** to install dependencies at the project root. DepsPug only runs an install when you ask.

<img src="assets/screenshots/standalone.png" width="600" alt="DepsPug highlights a React version mismatch and offers links to package.json and npm install">

## Install a single package with Quick Fix

Save `package.json`, place the cursor on an underlined version and press `⌘.` on macOS or `Ctrl+.` on Windows and Linux. Choose **Install name@version** to target one package or **Run npm install** / **Run yarn install** for the whole project.

<img src="assets/screenshots/quick-fix.png" width="600" alt="Quick Fix offers to install vite@^7.0.0 or run npm install for the whole project">

## One notification for multiple workspaces

In **npm Workspaces** and **Yarn Workspaces**, DepsPug checks both local and shared `node_modules` directories. The number next to **package.json** counts affected files. In this example, click **package.json (2)** to choose between `lib/package.json` and `sandbox/package.json`.

<img src="assets/screenshots/monorepo.png" width="600" alt="VS Code shows the lib and sandbox manifests side by side with one DepsPug notification for both files">

## Review issues from the status bar

Click the **DepsPug** issue count and select a package to open its line in `package.json`. The status bar shows progress during checks and installs, then clears once all issues are resolved. It still works with automatic notifications turned off.

<img src="assets/screenshots/dependency-issues.png" width="600" alt="The DepsPug status bar menu lists a missing package and three version mismatches across two workspaces">

## Getting started

1. If installing manually, download the `.vsix` from the [latest GitHub release](https://github.com/imlst/DepsPug/releases/latest) and run **Extensions: Install from VSIX…** in VS Code.
2. Open a trusted npm or Yarn project with a root `package.json`. DepsPug automatically checks `dependencies` and `devDependencies` against `node_modules`.
3. To check again at any time, run **DepsPug: Check Dependencies** from the Command Palette.

DepsPug rechecks when VS Code regains focus or reports changes to `package.json` or lockfiles, including changes made by Git. Automatic notifications appear only when the issues change.

## How installs work

### Single-package installs

Quick Fix supports exact versions and semver ranges. For local links and protocols such as `workspace:`, use the project-wide install action.

DepsPug rechecks the dependency before running the command in the directory containing the selected manifest.

- npm runs `npm install --no-save name@range`.
- Yarn runs `yarn add name@range` with `--dev` for `devDependencies`. At the root of a Yarn Classic monorepo, DepsPug adds `-W`.
- In a nested Yarn Classic workspace, DepsPug runs `yarn upgrade name` within the declared version range. This requires a `yarn.lock` file. In a new project, run `yarn install` first.

The command targets one package. The package manager may also install related dependencies or update the `node_modules` tree. Yarn may update the lockfile.

### Package manager selection

DepsPug checks the `depspug.packageManager` setting for each VS Code workspace folder. In `auto` mode, it first reads the `packageManager` field in the root `package.json`, such as `npm@10.8.2` or `yarn@4.0.0`. If the field is absent, DepsPug checks the project root for lockfiles.

| Files                                        | Action                                                   |
| -------------------------------------------- | -------------------------------------------------------- |
| `package-lock.json` or `npm-shrinkwrap.json` | `npm install`                                            |
| `yarn.lock`                                  | `yarn install`                                           |
| Lockfiles for both managers or neither       | Choose a manager when you click **Install dependencies** |

DepsPug remembers your choice for each folder in the current workspace. It saves separate choices for conflicting and missing lockfiles. An explicit package manager or a lockfile that identifies a single manager takes precedence over a saved choice. To override detection, set the folder preference to `npm` or `yarn`. Installation starts only when you request it.

## Settings

| Setting                  | Description                                                         |
| ------------------------ | ------------------------------------------------------------------- |
| `depspug.packageManager` | Choose `auto` (default), `npm`, or `yarn`.                          |
| `depspug.notify`         | Show or hide notifications when dependency issues change.           |
| `depspug.ignore`         | Exclude matching `package.json` paths relative to the project root. |

## Requirements

- Use VS Code 1.101 or later. The extension runs on the Node.js runtime bundled with VS Code.
- Open a trusted folder with a `package.json` at its root.
- Use a project that installs dependencies in `node_modules`. Yarn Plug’n’Play is unsupported.
- To install dependencies, make sure `npm` or `yarn` is available in the VS Code terminal.
- In `auto` mode, DepsPug skips projects that declare an unsupported package manager. It also skips projects with pnpm or Bun lockfiles when the `packageManager` field is absent.

[Release notes](https://github.com/imlst/DepsPug/releases) · [Report an issue](https://github.com/imlst/DepsPug/issues)
