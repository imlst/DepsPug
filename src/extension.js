"use strict";
const v = require("vscode");
const path = require("node:path");
const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const { project, included, resolver, inspect } = require("./check");
const { watchBranches } = require("./git");
const { managers, canInstallOne, singleInstall } = require("./packageManager");
const label = "DepsPug";
const action = "depspug.install";
const running = new Set();

function activate(context) {
  const { workspace: ws, window: win } = v;
  const diagnostics = v.languages.createDiagnosticCollection("depspug");
  const results = new Map();
  const pending = new Map();
  let timer,
    generation = 0;
  const keep = (...items) => context.subscriptions.push(...items);
  const config = (folder) => ws.getConfiguration("depspug", folder.uri);
  const status = win.createStatusBarItem(v.StatusBarAlignment.Right, 90);
  status.name = label;
  let checking = false;
  const allIssues = () =>
    [...results.values()].flatMap((result) => result.issues);
  function updateStatus() {
    const count = allIssues().length;
    status.command = undefined;
    if (running.size) {
      status.text = "$(sync~spin) Installing dependencies";
      status.tooltip = "DepsPug – Installing dependencies";
    } else if (checking) {
      status.text = "$(sync~spin) Checking dependencies";
      status.tooltip = "DepsPug – Checking dependencies";
    } else if (count) {
      status.text = "$(warning) DepsPug (" + count + ")";
      status.tooltip = "Show dependency issues";
      status.command = "depspug.showIssues";
    } else {
      status.hide();
      return;
    }
    status.show();
  }
  async function showIssues() {
    const items = allIssues().map((issue) => ({
      label: issue.name,
      description: (issue.actual ?? "Missing") + " → " + issue.requested,
      detail: ws.asRelativePath(issue.uri, true) + " · " + issue.section,
      issue,
    }));
    if (!items.length) return;
    const picked = await win.showQuickPick(items, {
      title: "DepsPug – Dependency issues",
      placeHolder: "Select a dependency to open package.json",
      matchOnDetail: true,
    });
    if (!picked) return;
    const current = allIssues().find(
      (item) => item.token === picked.issue.token,
    );
    if (current) await reveal(current);
  }
  async function readProject(folder) {
    const info = await project(
      folder.uri.fsPath,
      config(folder).get("packageManager", "auto"),
    );
    if (info?.ambiguity) {
      info.choiceKey =
        "manager:" + info.ambiguity + ":" + folder.uri.toString();
      const saved = context.workspaceState.get(info.choiceKey);
      if (managers.includes(saved)) info.manager = saved;
    }
    return info;
  }
  async function install(root, expected, token) {
    const folder = ws.workspaceFolders?.find((f) => f.uri.fsPath === root);
    if (!ws.isTrusted || !folder || running.has(root)) return;
    running.add(root);
    let started = false;
    try {
      const info = await readProject(folder);
      if (!info || (expected !== undefined && expected !== info.manager)) {
        schedule(true);
        return;
      }
      let manager = info.manager;
      if (!manager) {
        manager = await win.showQuickPick(managers, {
          title: "Select a package manager for " + folder.name,
          placeHolder: "Remember this choice for this project",
        });
        if (!managers.includes(manager)) return;
        const latest = await readProject(folder);
        if (latest?.choiceKey !== info.choiceKey || latest.manager) {
          schedule(true);
          return;
        }
        await context.workspaceState.update(info.choiceKey, manager);
      }
      if (
        !ws.isTrusted ||
        !ws.workspaceFolders?.some((f) => f.uri.fsPath === root)
      )
        return;
      let command = manager + " install";
      let execution;
      if (token !== undefined) {
        const issue = results
          .get(root)
          ?.issues.find((item) => item.token === token);
        if (
          !issue ||
          !canInstallOne(issue) ||
          !included(info, issue.uri.fsPath, config(folder).get("ignore", []))
        )
          return schedule(true);
        const doc = await ws.openTextDocument(issue.uri);
        const text = await fs.readFile(issue.uri.fsPath, "utf8");
        const problems = await inspect(issue.uri.fsPath, text, resolver(root));
        if (
          doc.isDirty ||
          doc.getText() !== text ||
          !problems.some(
            (p) =>
              p.section === issue.section &&
              p.name === issue.name &&
              p.requested === issue.requested,
          )
        ) {
          win.showWarningMessage(
            "Dependency changed or already installed. Save package.json and check again.",
          );
          return schedule(true);
        }
        const plan = await singleInstall(info, manager, issue);
        if (!plan) {
          win.showWarningMessage(
            "Yarn Classic needs a yarn.lock for this workspace. Run yarn install first.",
          );
          return;
        }
        const { cwd, args } = plan;
        command = "Install " + issue.name;
        execution = new v.ShellExecution(
          manager,
          args.map((value) => ({
            value,
            quoting: v.ShellQuoting.Strong,
          })),
          { cwd },
        );
      } else {
        execution = new v.ShellExecution(command, { cwd: root });
      }
      const task = new v.Task(
        { type: "depspug", root },
        folder,
        command,
        label,
        execution,
      );
      task.presentationOptions = {
        reveal: v.TaskRevealKind.Always,
        panel: v.TaskPanelKind.Dedicated,
      };
      updateStatus();
      await v.tasks.executeTask(task);
      started = true;
    } catch (e) {
      win.showErrorMessage(label + " – " + e.message);
    } finally {
      if (!started) {
        running.delete(root);
        updateStatus();
      }
    }
  }
  function notify(root, key, manifests, manager) {
    // Keep workspace paths out of command URIs and notification markup.
    const token = randomUUID();
    pending.set(token, { root, key, manifests, manager });
    const args = encodeURIComponent(JSON.stringify([token]));
    const count = manifests.length > 1 ? " (" + manifests.length + ")" : "";
    const open =
      "[package.json" +
      count +
      "](command:depspug.openManifest?" +
      args +
      ' "Open package.json")';
    const text = manager ? manager + " install" : "Install dependencies";
    const run = "[" + text + "](command:depspug.runInstall?" + args + ")";
    // Primary buttons force VS Code to expand the notification and show the source.
    Promise.resolve(
      win.showInformationMessage("Update dependencies · " + open + " · " + run),
    ).then(
      () => pending.delete(token),
      () => pending.delete(token),
    );
  }
  function current(token) {
    const item = pending.get(token);
    if (
      item &&
      ws.isTrusted &&
      results.get(item.root)?.key === item.key &&
      ws.workspaceFolders?.some((f) => f.uri.fsPath === item.root)
    )
      return item;
    if (item) schedule(true);
  }
  async function openManifest(token) {
    const item = current(token);
    if (!item) return;
    let target = item.manifests[0];
    if (item.manifests.length > 1) {
      target = await win.showQuickPick(
        item.manifests.slice().sort((a, b) => a.label.localeCompare(b.label)),
        {
          title: "Update dependencies",
          placeHolder: "Select a package.json",
          matchOnDescription: true,
        },
      );
    }
    if (!target || results.get(item.root)?.key !== item.key) return;
    await reveal(target);
  }
  async function reveal(target) {
    try {
      const doc = await ws.openTextDocument(target.uri);
      await win.showTextDocument(doc, {
        preview: false,
        selection: target.selection,
      });
    } catch {
      win.showInformationMessage(
        "Could not open package.json. Run Check Dependencies to refresh the list.",
      );
    }
  }
  async function scan(id, manual) {
    const entries = [],
      notices = [];
    let count = 0;
    for (const folder of ws.workspaceFolders || []) {
      const root = folder.uri.fsPath;
      const info = await readProject(folder);
      if (!info) continue;
      count++;
      const files = await ws.findFiles(
        new v.RelativePattern(folder, "**/package.json"),
        "**/{node_modules,.git,.yarn,.pnpm-store,.cache}/**",
      );
      const lookup = resolver(root);
      const previousTokens = new Map(
        (results.get(root)?.issues || []).map((p) => [
          JSON.stringify([p.uri.fsPath, p.section, p.name, p.requested]),
          p.token,
        ]),
      );
      const issues = [],
        manifests = [];
      const ignore = config(folder).get("ignore", []);
      for (const uri of files) {
        if (id !== generation) return;
        const file = uri.fsPath;
        if (!included(info, file, ignore)) continue;
        let text;
        try {
          text = await fs.readFile(file, "utf8");
        } catch {
          continue;
        }
        const problems = await inspect(file, text, lookup);
        if (!problems.length) continue;
        const doc = await ws.openTextDocument(uri);
        if (doc.isDirty || doc.getText() !== text) continue;
        const list = problems.map((p) => {
          const range = new v.Range(
            doc.positionAt(p.offset),
            doc.positionAt(p.offset + p.requested.length),
          );
          const msg =
            p.actual === null
              ? p.name + " is missing"
              : p.name +
                " – installed " +
                p.actual +
                ", expected " +
                p.requested;
          const d = new v.Diagnostic(range, msg, v.DiagnosticSeverity.Warning);
          d.source = label;
          const token =
            previousTokens.get(
              JSON.stringify([file, p.section, p.name, p.requested]),
            ) || randomUUID();
          issues.push({ ...p, uri, selection: range, token });
          return d;
        });
        entries.push([uri, list]);
        const relative = path.relative(root, file).split(path.sep).join("/");
        manifests.push({
          label: relative,
          uri,
          selection: list[0].range,
          description: list.length === 1 ? "1 issue" : list.length + " issues",
        });
      }
      notices.push({ root, folder, issues, manifests, manager: info.manager });
    }
    if (id !== generation) return;
    diagnostics.clear();
    diagnostics.set(entries);
    if (manual && !count)
      win.showInformationMessage(
        "Open an npm or Yarn project with a root package.json. Plug’n’Play is unsupported.",
      );
    const previous = new Map(results);
    results.clear();
    for (const { root, folder, issues, manifests, manager } of notices) {
      const key = JSON.stringify([
        manager,
        issues
          .map((p) => [p.uri.fsPath, p.section, p.name, p.actual, p.requested])
          .sort(),
      ]);
      const changed = key !== previous.get(root)?.key;
      results.set(root, { key, manager, issues });
      if (!issues.length) {
        if (manual) win.showInformationMessage("No dependency issues found.");
        continue;
      }
      if (
        running.has(root) ||
        (!manual && (!changed || !config(folder).get("notify", true)))
      )
        continue;
      notify(root, key, manifests, manager);
    }
  }
  function schedule(manual = false) {
    clearTimeout(timer);
    const id = ++generation;
    timer = setTimeout(
      async () => {
        checking = true;
        updateStatus();
        try {
          await scan(id, manual);
        } catch (e) {
          console.warn(label, e);
        } finally {
          if (id === generation) {
            checking = false;
            updateStatus();
          }
        }
      },
      manual ? 0 : 650,
    );
  }
  const refresh = () => schedule();
  const watcher = ws.createFileSystemWatcher(
    "**/{package.json,package-lock.json,npm-shrinkwrap.json,yarn.lock,pnpm-lock.yaml,bun.lock,bun.lockb,.pnp.cjs,.pnp.js,.yarn-integrity,install-state.gz}",
  );
  keep(
    diagnostics,
    status,
    watchBranches(v, refresh),
    watcher,
    {
      dispose() {
        clearTimeout(timer);
        generation++;
      },
    },
    watcher.onDidCreate(refresh),
    watcher.onDidDelete(refresh),
    watcher.onDidChange(refresh),
    ws.onDidChangeWorkspaceFolders(refresh),
    ws.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("depspug")) refresh();
    }),
    win.onDidChangeWindowState((s) => {
      if (s.focused) refresh();
    }),
    v.tasks.onDidEndTask((e) => {
      const def = e.execution.task.definition;
      if (def.type === "depspug") {
        running.delete(def.root);
        checking = true;
        updateStatus();
        refresh();
      }
    }),
    v.commands.registerCommand("depspug.showIssues", showIssues),
    v.commands.registerCommand("depspug.check", () => schedule(true)),
    v.commands.registerCommand("depspug.openManifest", openManifest),
    v.commands.registerCommand("depspug.runInstall", (token) => {
      const item = current(token);
      if (item) return install(item.root, item.manager);
    }),
    v.commands.registerCommand(action, install),
    v.languages.registerCodeActionsProvider(
      { scheme: "file", pattern: "**/package.json" },
      {
        provideCodeActions(doc, range, ctx) {
          const folder = ws.getWorkspaceFolder(doc.uri);
          const ds = ctx.diagnostics.filter((d) => d.source === label);
          if (!folder || !ds.length) return [];
          const root = folder.uri.fsPath;
          const manager = results.get(root)?.manager;
          const title = manager
            ? "Run " + manager + " install"
            : "Install dependencies";
          const fix = new v.CodeAction(title, v.CodeActionKind.QuickFix);
          fix.command = {
            command: action,
            title: fix.title,
            arguments: [root, manager],
          };
          fix.diagnostics = ds;
          const actions = [fix];
          if (doc.isDirty) return actions;
          for (const diagnostic of ds) {
            const issue = results
              .get(root)
              ?.issues.find(
                (p) =>
                  p.uri.fsPath === doc.uri.fsPath &&
                  (p.selection === diagnostic.range ||
                    p.selection.isEqual?.(diagnostic.range)),
              );
            if (!issue || !canInstallOne(issue)) continue;
            const title = "Install " + issue.name + "@" + issue.requested;
            const one = new v.CodeAction(title, v.CodeActionKind.QuickFix);
            one.command = {
              command: action,
              title,
              arguments: [root, manager, issue.token],
            };
            one.diagnostics = [diagnostic];
            actions.push(one);
          }
          return actions;
        },
      },
      { providedCodeActionKinds: [v.CodeActionKind.QuickFix] },
    ),
  );
  refresh();
}
module.exports = { activate };
