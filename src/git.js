"use strict";

// The built-in Git extension also handles worktrees and repositories above the workspace.
function watchBranches(v, refresh) {
  const repos = new Map();
  const events = [];
  let disposed = false;

  function track(repo) {
    if (repos.has(repo)) return;
    const branch = () => repo.state.HEAD?.name || repo.state.HEAD?.commit;
    let last = branch();
    repos.set(
      repo,
      repo.state.onDidChange(() => {
        const current = branch();
        if (!current || current === last) return;
        last = current;
        refresh();
      }),
    );
  }
  function forget(repo) {
    repos.get(repo)?.dispose();
    repos.delete(repo);
  }
  async function connect() {
    const git = v.extensions.getExtension("vscode.git");
    if (!git) return;
    const extension = await git.activate();
    if (disposed || !extension.enabled) return;
    const api = extension.getAPI(1);
    events.push(
      api.onDidOpenRepository(track),
      api.onDidCloseRepository(forget),
    );
    api.repositories.forEach(track);
  }
  connect().catch((error) => console.warn("DepsPug Git", error));
  return {
    dispose() {
      disposed = true;
      events.forEach((event) => event.dispose());
      repos.forEach((_, repo) => forget(repo));
    },
  };
}

module.exports = { watchBranches };
