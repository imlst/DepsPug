# Developing DepsPug

Open the project root in VS Code. The extension uses JavaScript (CommonJS). Run `npm ci` if you have not installed the dependencies yet.

## Debugging in VS Code

1. Select the **DepsPug** launch configuration and press **F5**.
2. In the Extension Development Host window, open a trusted npm or Yarn project with a `package.json` at its root.
3. Run **DepsPug: Check Dependencies** from the Command Palette.
4. Restart the debugging session after making changes. To test navigation, click the `package.json` link. Clicking `npm install` or `yarn install` runs a real installation in the test project.

## Project structure

| File                      | Purpose                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------- |
| `src/extension.js`        | Activation, events, diagnostics, notifications, file selection, Quick Fix actions, and npm or Yarn tasks |
| `src/packageManager.js`   | Package manager detection and command preparation for single-package installs                            |
| `src/check.js`            | Package resolution, workspace filtering, version checks, and diagnostic ranges                           |
| `package.json`            | Extension version, settings, commands, dependencies, and npm scripts                                     |
| `assets/icon.png`         | Icon shown in the Extensions view                                                                        |
| `README.md`               | Extension documentation displayed in VS Code                                                             |
| `CHANGELOG.md`            | Release notes displayed in the extension’s Changelog tab                                                 |
| `test/extension.test.cjs` | Tests using a temporary monorepo and a mock VS Code API                                                  |
| `scripts/package.py`      | VSIX build script using `scripts/template.vsixmanifest`                                                  |

## Testing and packaging

Use Node.js 24 and npm for development. Packaging also requires Python 3.9 or later, available as `python3`. On Windows, you can run `py -3 scripts/package.py` directly. You only need Yarn to install dependencies in a Yarn project.

```sh
npm test
npm run package
```

The tests create a temporary project and simulate `npm install` and `yarn install`. The build writes the VSIX file to `dist/`. To install it, run **Extensions: Install from VSIX…** in VS Code.

On pushes and pull requests, GitHub Actions runs the tests on Node.js 24 and on Node.js 22.15.1, the runtime bundled with VS Code 1.101. CI uses Node.js 24 to audit dependencies and build the VSIX, then uploads it as `depspug-vsix` after both test runs pass.

Git ignores `node_modules`. After cloning the repository, run `npm ci` with access to the npm registry. To add a runtime dependency, run `npm install <name>` and commit the updated `package-lock.json` alongside `package.json`.

## Preparing the next release

```sh
npm version patch --no-git-tag-version
npm test
npm run package
```

Update `CHANGELOG.md` for the release. The build reads the version, keywords, categories, links and gallery banner from `package.json`. It packages the icon, `src/`, the README, the changelog, the license, the extension manifest and runtime dependencies. If you add another source directory, include it in the build script’s `collect()` function.

Use relative paths under `assets/screenshots/` in the README. The build replaces them with HTTPS links to the files on GitHub and omits the screenshots from the VSIX. Push the images to `main` before releasing the extension.
