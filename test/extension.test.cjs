const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const root = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "depspug-"));
function write(p, o) {
  const file = path.join(root, p);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(o, null, 2));
  return { fsPath: file };
}
const files = [
  write("package.json", {
    workspaces: { packages: ["apps/*", "packages/*"] },
    packageManager: "yarn@1.22.22",
  }),
  write("apps/web/package.json", {
    dependencies: { vue: "^3.0.0", a: "^2.0.0", "@org/ui": "workspace:*" },
    devDependencies: { vite: "~5.0.1" },
  }),
  write("packages/ui/package.json", {
    dependencies: { vue: "^3.0.0", a: "2.0.1" },
  }),
  write("other/package.json", { dependencies: { no: "^1" } }),
];
write("yarn.lock", "");
write("node_modules/vue/package.json", { version: "3.4.0" });
write("node_modules/a/package.json", { version: "2.0.1" });
write("apps/web/node_modules/a/package.json", { version: "1.0.0" });
write("node_modules/@org/ui/package.json", { version: "0.3.2" });
const folder = { name: "demo", uri: { fsPath: root } };
let change, end, fixes, entries;
const infos = [],
  tasks = [],
  prompts = [],
  commands = {};
const idle = () => {};
const opened = [],
  selections = [],
  closers = [];
let pickIndex = 0;
function notify(msg, ...items) {
  if (!msg.startsWith("Update dependencies")) {
    infos.push(msg);
    return Promise.resolve();
  }
  assert.equal(items.length, 0);
  prompts.push(msg);
  return new Promise((resolve) => closers.push(resolve));
}
function parse(msg) {
  const links = [
    ...msg.matchAll(
      /\[([^\]]+)\]\(((?:https?:\/\/|command:|file:)[^\)\s]+)(?: (["'])(.+?)(\3))?\)/gi,
    ),
  ];
  assert.equal(links.length, 2);
  return links.map(([, text, href]) => {
    const [id, query] = href.slice(8).split("?");
    const args = JSON.parse(decodeURIComponent(query));
    return { text, click: () => commands[id](...args) };
  });
}
class Task {
  constructor(definition, scope, name, source, execution) {
    Object.assign(this, { definition, scope, name, source, execution });
  }
}
let branchEvent;
const gitState = {
  HEAD: { name: "main" },
  onDidChange(fn) {
    branchEvent = fn;
    return {
      dispose() {
        branchEvent = undefined;
      },
    };
  },
};
const gitApi = {
  repositories: [{ state: gitState }],
  onDidOpenRepository: () => ({ dispose: idle }),
  onDidCloseRepository: () => ({ dispose: idle }),
};
const status = {
  show() {
    this.visible = true;
  },
  hide() {
    this.visible = false;
  },
};
const vscode = {
  extensions: {
    getExtension: () => ({
      activate: async () => ({ enabled: true, getAPI: () => gitApi }),
    }),
  },
  StatusBarAlignment: { Right: 1 },
  ShellQuoting: { Strong: 1 },
  workspace: {
    isTrusted: true,
    asRelativePath: (uri) => path.relative(root, uri.fsPath),
    workspaceFolders: [folder],
    getWorkspaceFolder: () => folder,
    getConfiguration: () => ({ get: (_, d) => d }),
    findFiles: async () => files,
    openTextDocument: async (uri) => ({
      uri,
      getText: () => fs.readFileSync(uri.fsPath, "utf8"),
      positionAt: (p) => p,
    }),
    createFileSystemWatcher: () => ({
      onDidChange: (fn) => (change = fn),
      onDidCreate: idle,
      onDidDelete: idle,
    }),
    onDidChangeWorkspaceFolders: idle,
    onDidChangeConfiguration: idle,
  },
  languages: {
    createDiagnosticCollection: () => ({
      clear: idle,
      set: (e) => (entries = e),
    }),
    registerCodeActionsProvider: (_, f) => (fixes = f),
  },
  commands: { registerCommand: (k, fn) => (commands[k] = fn) },
  window: {
    createStatusBarItem: () => status,
    onDidChangeWindowState: idle,
    showInformationMessage: notify,
    showWarningMessage: assert.fail,
    showTextDocument: async (doc, opts) =>
      opened.push([doc.uri.fsPath, opts.selection]),
    showQuickPick: async (items) => {
      selections.push(items);
      return items[pickIndex];
    },
  },
  tasks: {
    onDidEndTask: (fn) => (end = fn),
    executeTask: async (task) => tasks.push(task),
  },
  Task,
  ShellExecution: class {
    constructor(cmd, opts, options) {
      if (options) {
        this.args = opts.map((arg) => {
          assert.equal(arg.quoting, vscode.ShellQuoting.Strong);
          return arg.value;
        });
        opts = options;
      }
      this.cmd = cmd;
      this.cwd = opts.cwd;
    }
  },
  TaskRevealKind: {},
  TaskPanelKind: {},
  RelativePattern: class {},
  DiagnosticSeverity: {},
  Range: class {
    constructor(start, end) {
      Object.assign(this, { start, end });
    }
  },
  Diagnostic: class {
    constructor(range, message) {
      Object.assign(this, { range, message });
    }
  },
  CodeAction: class {
    constructor(title) {
      this.title = title;
    }
  },
  CodeActionKind: {},
};
const Module = require("node:module"),
  load = Module._load;
Module._load = function (id, ...args) {
  if (id === "vscode") return vscode;
  return load.call(this, id, ...args);
};
const wait = () => new Promise((r) => setTimeout(r, 950));
(async () => {
  const check = require("../src/check");
  const info = await check.project(root);
  assert(info);
  assert.equal(check.included(info, files[3].fsPath, []), false);
  const grouped = { ...info, patterns: ["{apps,packages}/*", "!packages/ui"] };
  assert.equal(check.included(grouped, files[1].fsPath, []), true);
  assert.equal(check.included(grouped, files[2].fsPath, []), false);
  assert.equal(check.included(grouped, files[1].fsPath, ["**/web/**"]), false);
  assert.equal(info.manager, "yarn");
  const saved = new Map();
  require("../src/extension").activate({
    subscriptions: [],
    workspaceState: {
      get: (key) => saved.get(key),
      update: (key, value) => saved.set(key, value),
    },
  });
  await wait();
  assert.equal(status.visible, true);
  assert.match(status.text, /DepsPug \(2\)/);
  assert.equal(entries.length, 1);
  assert.equal(entries[0][0], files[1]);
  const ds = entries[0][1];
  assert.equal(ds.length, 2);
  assert.match(ds[0].message, /installed 1.0.0/);
  assert.match(ds[1].message, /vite is missing/);
  assert.equal(
    fs
      .readFileSync(files[1].fsPath, "utf8")
      .slice(ds[0].range.start, ds[0].range.end),
    "^2.0.0",
  );

  assert.equal(prompts.length, 1);
  assert.equal(tasks.length, 0);
  assert.ok(prompts[0].startsWith("Update dependencies · "));
  assert.ok(!prompts[0].includes("demo") && !prompts[0].includes(root));
  const [single, install] = parse(prompts[0]);
  assert.equal(single.text, "package.json");
  assert.equal(install.text, "yarn install");
  await single.click();
  assert.equal(selections.length, 0);
  assert.deepEqual(opened, [[files[1].fsPath, ds[0].range]]);
  assert.equal(tasks.length, 0);
  await install.click();
  assert.match(status.text, /Installing/);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].execution.cmd, "yarn install");
  assert.equal(tasks[0].execution.cwd, root);
  const qa = fixes.provideCodeActions({ uri: files[1] }, null, {
    diagnostics: ds,
  })[0];
  assert.equal(qa.title, "Run yarn install");
  const fix = qa.command;
  assert.equal(fix.title, "Run yarn install");
  await commands[fix.command](...fix.arguments);
  assert.equal(tasks.length, 1);
  end({ execution: { task: tasks[0] } });
  await commands[fix.command](...fix.arguments);
  assert.equal(tasks.length, 2);
  assert.equal(tasks[1].execution.cwd, root);
  assert.equal(tasks[1].execution.cmd, "yarn install");
  write("apps/web/node_modules/a/package.json", { version: "2.0.1" });
  write("node_modules/vite/package.json", { version: "5.0.3" });
  end({ execution: { task: tasks[1] } });
  change();
  await wait();
  assert.equal(entries.length, 0);
  assert.equal(status.visible, false);
  commands["depspug.check"]();
  await wait();
  assert.deepEqual(infos, ["No dependency issues found."]);
  write("package.json", {
    workspaces: ["apps/*", "packages/*"],
    dependencies: { a: "^4" },
  });
  write("packages/ui/package.json", {
    devDependencies: { a: "^5", missing: "^3" },
  });
  change();
  await wait();
  assert.equal(entries.length, 2);
  assert.equal(prompts.length, 2);
  const [multi, run] = parse(prompts[1]);
  assert.equal(multi.text, "package.json (2)");
  pickIndex = -1;
  await multi.click();
  assert.equal(opened.length, 1);
  assert.deepEqual(
    selections[0].map((x) => x.label),
    ["package.json", "packages/ui/package.json"],
  );
  assert.deepEqual(
    selections[0].map((x) => x.description),
    ["1 issue", "2 issues"],
  );
  pickIndex = 1;
  await multi.click();
  assert.equal(opened[1][0], files[2].fsPath);
  assert.equal(opened[1][1], entries[1][1][0].range);
  pickIndex = 0;
  await multi.click();
  assert.equal(opened[2][0], files[0].fsPath);
  assert.equal(tasks.length, 2);
  await run.click();
  assert.equal(tasks.length, 3);
  assert.equal(tasks[2].execution.cwd, root);
  closers[1]();
  await Promise.resolve();
  await multi.click();
  assert.equal(opened.length, 3);
  console.log(
    "PASS: notification link parsing, single file, first issue selection, two file paths, cancel, counts, install, closed notice",
  );
  end({ execution: { task: tasks[2] } });
  const remove = (file) => fs.unlinkSync(path.join(root, file));
  const refresh = async () => {
    const before = entries;
    commands["depspug.check"]();
    for (let i = 0; i < 100 && entries === before; i++)
      await new Promise((resolve) => setTimeout(resolve, 20));
    assert.notEqual(entries, before);
    return parse(prompts.at(-1))[1];
  };
  const quickFix = () =>
    fixes.provideCodeActions({ uri: entries[0][0] }, null, {
      diagnostics: entries[0][1],
    })[0];

  remove("yarn.lock");
  write("package-lock.json", {});
  const npm = await refresh();
  assert.equal(entries.length, 2);
  assert.equal(npm.text, "npm install");
  await npm.click();
  assert.equal(tasks[3].execution.cmd, "npm install");
  assert.equal(tasks[3].execution.cwd, root);
  end({ execution: { task: tasks[3] } });
  const npmFix = quickFix().command;
  assert.equal(npmFix.title, "Run npm install");
  await commands[npmFix.command](...npmFix.arguments);
  assert.equal(tasks[4].execution.cmd, "npm install");
  end({ execution: { task: tasks[4] } });

  write("yarn.lock", "");
  await npm.click();
  assert.equal(tasks.length, 5);
  const conflict = await refresh();
  assert.equal(conflict.text, "Install dependencies");
  assert.equal(quickFix().title, conflict.text);
  pickIndex = -1;
  await conflict.click();
  assert.deepEqual(selections.at(-1), ["npm", "yarn"]);
  assert.equal(saved.size, 0);
  assert.equal(tasks.length, 5);
  pickIndex = 1;
  await conflict.click();
  assert.equal(tasks[5].execution.cmd, "yarn install");
  end({ execution: { task: tasks[5] } });
  assert.equal((await refresh()).text, "yarn install");
  vscode.workspace.getConfiguration = () => ({
    get: (key, fallback) => (key === "packageManager" ? "npm" : fallback),
  });
  assert.equal((await refresh()).text, "npm install");
  vscode.workspace.getConfiguration = () => ({
    get: (_, fallback) => fallback,
  });

  remove("package-lock.json");
  remove("yarn.lock");
  write("package.json", { dependencies: { missing: "^1" } });
  const missing = await refresh();
  assert.equal(missing.text, "Install dependencies");
  pickIndex = 0;
  await missing.click();
  assert.equal(tasks[6].execution.cmd, "npm install");
  end({ execution: { task: tasks[6] } });
  assert.equal((await refresh()).text, "npm install");
  write("npm-shrinkwrap.json", {});
  assert.equal((await check.project(root)).manager, "npm");
  write("package.json", { packageManager: "yarn@4.0.0" });
  assert.equal((await check.project(root)).manager, "yarn");
  assert.equal((await check.project(root, "npm")).manager, "npm");
  remove("npm-shrinkwrap.json");
  write("package.json", { packageManager: "npm@10.8.2" });
  assert.equal((await check.project(root)).manager, "npm");
  for (const manager of ["pnpm@9", "bun@1"]) {
    write("package.json", { packageManager: manager });
    assert.equal(await check.project(root), undefined);
  }
  write("package.json", {});
  for (const file of ["pnpm-lock.yaml", "bun.lockb", "bun.lock"]) {
    write(file, "");
    assert.equal(await check.project(root), undefined);
    remove(file);
  }
  console.log(
    "PASS: npm workspaces, install, quick fix, stale links, manager priority, lock conflicts, cancel, saved choice, unsupported managers",
  );
  write("package.json", {
    workspaces: ["apps/*"],
    packageManager: "yarn@1.22.22",
  });
  write("apps/web/package.json", {
    devDependencies: {
      "@org/test": "^2.0.0",
      local: "workspace:*",
      "--bad": "1.0.0",
    },
  });
  write("yarn.lock", "");
  gitState.HEAD = { name: "feature/test" };
  branchEvent();
  await wait();
  assert.match(status.text, /DepsPug \(3\)/);
  pickIndex = 0;
  await commands[status.command]();
  assert.equal(selections.at(-1)[0].label, "@org/test");
  assert.equal(opened.at(-1)[0], files[1].fsPath);
  const actions = () =>
    fixes.provideCodeActions({ uri: files[1] }, null, {
      diagnostics: entries[0][1],
    });
  assert.equal(actions().length, 2);
  const one = actions()[1].command;
  assert.equal(one.title, "Install @org/test@^2.0.0");
  await commands[one.command](...one.arguments);
  assert.equal(tasks[7].execution.cmd, "yarn");
  assert.deepEqual(tasks[7].execution.args, ["upgrade", "@org/test"]);
  assert.equal(tasks[7].execution.cwd, path.join(root, "apps/web"));
  end({ execution: { task: tasks[7] } });
  write("package.json", { workspaces: ["apps/*"], packageManager: "npm@10" });
  await refresh();
  const npmOne = actions()[1].command;
  await commands[npmOne.command](...npmOne.arguments);
  assert.equal(tasks[8].execution.cmd, "npm");
  assert.deepEqual(tasks[8].execution.args, [
    "install",
    "--no-save",
    "@org/test@^2.0.0",
  ]);
  assert.equal(tasks[8].execution.cwd, path.join(root, "apps/web"));
  end({ execution: { task: tasks[8] } });
  const { singleInstall } = require("../src/packageManager");
  const dev = {
    uri: files[1],
    section: "devDependencies",
    name: "@org/test",
    requested: "^2.0.0",
  };
  const modern = await singleInstall(
    { root, patterns: ["apps/*"], yarnMajor: 4 },
    "yarn",
    dev,
  );
  assert.deepEqual(modern.args, ["add", "--dev", "@org/test@^2.0.0"]);
  remove("yarn.lock");
  assert.equal(
    await singleInstall(
      { root, patterns: ["apps/*"], yarnMajor: 1 },
      "yarn",
      dev,
    ),
    undefined,
  );
  for (const yarnMajor of [1, 4]) {
    const plan = await singleInstall(
      { root, patterns: ["apps/*"], yarnMajor },
      "yarn",
      {
        uri: files[0],
        section: "dependencies",
        name: "lib",
        requested: "~1.2.0",
      },
    );
    assert.deepEqual(
      plan.args,
      yarnMajor === 1 ? ["add", "-W", "lib@~1.2.0"] : ["add", "lib@~1.2.0"],
    );
  }
  write("apps/web/package.json", {});
  vscode.window.showWarningMessage = (message) =>
    assert.match(message, /changed/);
  await commands[npmOne.command](...npmOne.arguments);
  assert.equal(tasks.length, 9);
  await wait();
  assert.equal(status.visible, false);
  console.log(
    "PASS: branch switch, status navigation, single-package tasks, stale action",
  );
  write(".pnp.cjs", "");
  assert.equal(await check.project(root), undefined);
  console.log(
    "PASS: workspaces, hoisting, local precedence, missing dev dependency, workspace protocol, diagnostic ranges, root task, one prompt, duplicate prevention, quick fix, refresh, PnP skip",
  );
})()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(root, { recursive: true, force: true }));
