# Where these skills come from

Vendored copy of the official Expo agent skills, so an agent working on `apps/mobile` has them in the repo
without a network install.

| | |
|---|---|
| Upstream | https://github.com/expo/skills (MIT, Expo team) |
| Source path | `plugins/expo/skills/` |
| Commit copied | `d7589dd9875ad491421babcd1cc530a330cee9d4` (2026-12-08) |
| Copied on | 2026-12-10 |
| Skills | 23 (`expo` plugin only; `expo-experiments` is not copied) |

## Updating

Copy the same folder again from a newer upstream commit, replace the contents here, and update the two
values above:

```bash
git clone --depth 1 https://github.com/expo/skills /tmp/expo-skills
rsync -a --delete --exclude UPSTREAM.md /tmp/expo-skills/plugins/expo/skills/ .claude/skills/
```

`rsync --delete` would remove `UPSTREAM.md` without the exclude, so keep it.

## What is not copied and why

- `plugins/expo-experiments/` (`expo-mascot`, `expo-migrate-module`): upstream marks these experimental and
  says the guidance may change or be retired. Nothing in this app uses either.
- The plugin manifests (`plugin.json`, `.claude-plugin/`, `.mcp.json`, `mcp_config.json`): they exist to install
  the skills as a Claude Code / Codex / Antigravity plugin. This repo keeps a plain copy instead, so no
  marketplace login or MCP server is needed to read them.
- `eval-harness/` and the upstream CI scripts: upstream's own test suite, not needed here.

## Which skills are free and which cost money

Every skill under `eas-*` exists to drive Expo Application Services. EAS builds on the free plan have a
monthly build limit, and `eas-app-stores` / `eas-workflows` / `eas-update` describe paid tiers as well.
Read the "costs and plan limits" note at the top of those files before following them, and do not start a
paid action (a submission, an extra build, an update rollout) without the owner's approval.
