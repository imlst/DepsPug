# Changelog

## 1.3.1

- Fixed the VSIX manifest so DepsPug is listed publicly in VS Code Marketplace.

## 1.3.0

- DepsPug now relies on file changes and window focus to recheck dependencies after Git operations. Switching branches alone no longer triggers a check through the VS Code Git extension.
- Renamed the extension to **DepsPug – Dependency Checker** and added screenshots of notifications, Quick Fix, workspaces and the status bar.

## 1.2.0

- Detect missing packages and version mismatches in `dependencies` and `devDependencies` across npm and Yarn workspaces.
- Open the affected `package.json` or run a project-wide install from a notification.
- Install a single package with Quick Fix and review outstanding issues from the status bar.
