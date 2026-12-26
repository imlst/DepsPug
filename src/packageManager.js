"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const semver = require("semver");

const managers = ["npm", "yarn"];

async function detectManager(root, declared, preference) {
  const files = new Set(await fs.readdir(root));
  if (files.has(".pnp.cjs") || files.has(".pnp.js")) return;

  if (managers.includes(preference)) return { manager: preference };
  if (declared) {
    const name = String(declared).split("@")[0];
    return managers.includes(name) ? { manager: name } : undefined;
  }
  if (
    ["pnpm-lock.yaml", "bun.lock", "bun.lockb"].some((file) => files.has(file))
  )
    return;

  const npm =
    files.has("package-lock.json") || files.has("npm-shrinkwrap.json");
  const yarn = files.has("yarn.lock");
  if (npm !== yarn) return { manager: npm ? "npm" : "yarn" };
  return { manager: null, ambiguity: npm ? "multiple" : "missing" };
}

function canInstallOne({ name, requested }) {
  // Never treat package names as CLI options or local paths.
  return (
    /^(?:@[\w~][\w.~+-]*\/)?[\w~][\w.~+-]*$/.test(name) &&
    !!requested.trim() &&
    !!semver.validRange(requested)
  );
}

async function isYarnClassic(info) {
  if (info.yarnMajor) return info.yarnMajor === 1;
  const files = await fs.readdir(info.root);
  if (files.includes(".yarnrc.yml")) return false;
  if (!files.includes("yarn.lock")) return true;
  const lock = await fs.open(path.join(info.root, "yarn.lock"));
  try {
    const { buffer } = await lock.read(Buffer.alloc(1024), 0, 1024, 0);
    return !buffer.toString().includes("__metadata:");
  } finally {
    await lock.close();
  }
}

async function singleInstall(info, manager, issue) {
  const cwd = path.dirname(issue.uri.fsPath);
  const spec = issue.name + "@" + issue.requested;
  const args = manager === "npm" ? ["install", "--no-save"] : ["add"];
  if (manager === "yarn") {
    if (issue.section === "devDependencies") args.push("--dev");
    if (info.patterns.length && (await isYarnClassic(info))) {
      if (cwd === info.root) args.push("-W");
      else {
        // Classic can unlink an existing dependency on an identical workspace add.
        // Upgrade by name uses the current range and keeps the original section.
        if (!(await fs.readdir(info.root)).includes("yarn.lock")) return;
        return { cwd, args: ["upgrade", issue.name] };
      }
    }
  }
  args.push(spec);
  return { cwd, args };
}

module.exports = { detectManager, managers, canInstallOne, singleInstall };
