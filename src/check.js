"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const semver = require("semver");
const { minimatch } = require("minimatch");

const { detectManager } = require("./packageManager");

async function project(root, preference = "auto") {
  let pkg, detection;
  try {
    pkg = JSON.parse(
      await fs.readFile(path.join(root, "package.json"), "utf8"),
    );
    if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) return;
    detection = await detectManager(root, pkg.packageManager, preference);
  } catch {
    return;
  }
  if (!detection) return;
  const patterns = pkg.workspaces?.packages ?? pkg.workspaces;
  return {
    root,
    ...detection,
    yarnMajor: Number(/^yarn@(\d+)/.exec(pkg.packageManager)?.[1]) || undefined,
    patterns: Array.isArray(patterns)
      ? patterns.filter((p) => typeof p === "string")
      : [],
  };
}
function included(info, file, ignore) {
  const relative = path.relative(info.root, file).split(path.sep).join("/");
  if (relative === "package.json") return true;
  if (
    relative.startsWith("../") ||
    path.isAbsolute(relative) ||
    ignore.some((g) => minimatch(relative, g, { dot: true }))
  )
    return false;
  const dir = path.posix.dirname(relative);
  const match = (g) =>
    minimatch(dir, g.replace(/^\.\//, "").replace(/\/$/, ""), {
      dot: true,
      nonegate: true,
    });
  return (
    !info.patterns.length ||
    (info.patterns.some((g) => !g.startsWith("!") && match(g)) &&
      !info.patterns.some((g) => g.startsWith("!") && match(g.slice(1))))
  );
}
function resolver(root) {
  const cache = new Map();
  async function lookup(dir, name) {
    const file = path.join(dir, "node_modules", name, "package.json");
    if (!cache.has(file))
      cache.set(
        file,
        fs
          .readFile(file, "utf8")
          .then((s) => JSON.parse(s).version || "unknown")
          .catch((e) => (e.code === "ENOENT" ? null : "unknown")),
      );
    const v = await cache.get(file);
    if (v !== null || dir === root || path.dirname(dir) === dir) return v;
    return lookup(path.dirname(dir), name);
  }
  return lookup;
}
function accepts(version, spec) {
  if (version === null) return false;
  const range = spec
    .replace(/^workspace:/, "")
    .replace(/^npm:(?:@[^/]+\/)?[^@]+@/, "");
  return !semver.validRange(range) || semver.satisfies(version, range);
}
async function inspect(file, text, lookup) {
  let pkg;
  try {
    pkg = JSON.parse(text);
  } catch {
    return [];
  }
  if (!pkg || typeof pkg !== "object") return [];
  const problems = [];
  for (const section of ["dependencies", "devDependencies"]) {
    const deps = pkg[section];
    if (!deps || typeof deps !== "object") continue;
    const block = new RegExp('"' + section + '"\\s*:\\s*\\{([^{}]*)\\}').exec(
      text,
    );
    if (!block) continue;
    const start = block.index + block[0].indexOf("{") + 1;
    for (const entry of block[1].matchAll(/"([^"]+)"\s*:\s*"([^"]*)"/g)) {
      const [, name, requested] = entry;
      if (
        deps[name] !== requested ||
        !/^(?:@[\w~-][\w.~+-]*\/)?[\w~-][\w.~+-]*$/.test(name)
      )
        continue;
      const actual = await lookup(path.dirname(file), name);
      if (accepts(actual, requested)) continue;
      const offset =
        start + entry.index + entry[0].length - 1 - requested.length;
      problems.push({ section, name, requested, actual, offset });
    }
  }
  return problems;
}
module.exports = { project, included, resolver, inspect };
