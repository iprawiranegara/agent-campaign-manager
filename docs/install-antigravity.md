# Install for Antigravity

Use a local Antigravity (`agy` CLI, Antigravity App, or IDE) runtime that supports native plugins, `${PLUGIN_ROOT}` / `${PLUGIN_DATA}` expansion, and `PreInvocation` command hooks. The reference validation uses Antigravity CLI `1.5.19` / Hub `2.36.0` on Linux with Node.js 24.18.0.

First [install the command](install.md) and the [dependencies](dependencies.md) your campaign profiles need. Superpowers and Co-Researcher can be installed in Antigravity via `agy plugin import`.

## 1. Initialize and prepare

Linux/macOS:

```sh
campaign-manager init
campaign-manager prepare antigravity --output "$HOME/.local/share/agent-campaign-manager/antigravity-0.2.0"
agy plugin validate --strict "$HOME/.local/share/agent-campaign-manager/antigravity-0.2.0/agent-campaign-manager"
agy plugin install "$HOME/.local/share/agent-campaign-manager/antigravity-0.2.0/agent-campaign-manager"
agy plugin list
```

Native Windows PowerShell:

```powershell
$campaignInstall = Join-Path $env:LOCALAPPDATA 'agent-campaign-manager/antigravity-0.2.0'
campaign-manager init
campaign-manager prepare antigravity --output $campaignInstall
agy plugin validate --strict (Join-Path $campaignInstall 'agent-campaign-manager')
agy plugin install (Join-Path $campaignInstall 'agent-campaign-manager')
agy plugin list
```

Preparation never overwrites an existing output; choose a new `--output` for an update. Use the same `--state-dir` on `init`, preparation and the dashboard when selecting a nondefault ledger.

The generated `agent-campaign-manager/` directory is a standalone Antigravity plugin with:

- `plugin.json` (`name: "agent-campaign-manager"`, `logo: "assets/logo.svg"`);
- `mcp_config.json`, which defines MCP server `campaign` (surfaced in Antigravity as `agent-campaign-manager_campaign`) starting `${PLUGIN_ROOT}/packages/mcp-server/src/server.mjs` with `CAMPAIGN_HARNESS=antigravity`, `CAMPAIGN_CONTEXT_HOOKS=1` and the selected `CAMPAIGN_STATE_DIR`;
- `hooks.json`, a `PreInvocation` command hook running `packages/mcp-server/src/antigravity-hook.mjs`;
- the seven campaign skills (`campaign-*`).

Antigravity installs the plugin globally into `~/.gemini/config/plugins/agent-campaign-manager`, so it becomes available across all workspaces automatically.

## 2. How identity and compaction reminders work in Antigravity

Antigravity sends the active conversation ID on every MCP tool call in `_meta["antigravity.google/conversation_id"]`. The server isolates per-conversation bindings by that ID and records `client: antigravity` on `campaign_bind`. Values passed by the model as `thread_id` or `client` are overridden.

Because Antigravity command hooks (`PreInvocation`) run in a separate short-lived process from the MCP server, `server.mjs` writes a private per-conversation binding record (`mode 0600`) under `${PLUGIN_DATA}/bindings` (or `CAMPAIGN_BINDING_DIR`) when bound, and removes it on `campaign_unbind` or server exit. On `PreInvocation`, `antigravity-hook.mjs` checks that binding record, verifies the server PID is still running, scans the session's `transcriptPath` for new `SYSTEM` `CHECKPOINT` compaction steps after binding, and injects a bounded (`<= 2,000` characters) read-only `systemMessage` when compacted state changes. Unbound conversations return `{}` with no database access.

## 3. Verify in a new session

Start a new Antigravity CLI (`agy`) or Hub session; sessions started before installation do not load the new plugin. Ask the agent to call `campaign_list` on `agent-campaign-manager_campaign`; a new ledger returns an empty list.

To verify compaction reminders, use a disposable `--state-dir`, approve a test campaign, bind it, and run until Antigravity writes a `CHECKPOINT` step (or test `antigravity-hook.mjs` against a fixture transcript). Unbound sessions receive nothing.

## Updates and removal

Prepare the new version into a new output directory, then reinstall:

```sh
agy plugin uninstall agent-campaign-manager
agy plugin install "<new output directory>/agent-campaign-manager"
```

To remove it completely:

```sh
agy plugin uninstall agent-campaign-manager
```

Removal leaves the campaign ledger intact. Every new MCP process starts unbound and requires an explicit rebind.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Tools missing | Start a new Antigravity session. Run `agy plugin list` and confirm `agent-campaign-manager` is enabled. |
| Server fails to start | Run the command from `mcp_config.json` manually (replacing `${PLUGIN_ROOT}` with the installed plugin path). The server exits with code 2 when `CAMPAIGN_HARNESS` / `CAMPAIGN_CONTEXT_HOOKS` are inconsistent. |
| Reminders absent | Bind first, then wait for a `CHECKPOINT` compaction step in `transcriptPath`. Check `PreInvocation` logs and verify `${PLUGIN_DATA}/bindings` is shared between MCP and hook processes. |
| Empty state or wrong campaigns | Check `CAMPAIGN_STATE_DIR` in `mcp_config.json`. Regenerate rather than editing installed files in place. |
| `CAMPAIGN_RUNTIME_IDENTITY_REQUIRED` | Call came without Antigravity `_meta["antigravity.google/conversation_id"]`. Ensure `CAMPAIGN_HARNESS=antigravity` is only used inside Antigravity. |

References: [Antigravity plugins](https://antigravity.google/docs/plugins), [building plugins](https://antigravity.google/docs/build-plugins), [hooks](https://antigravity.google/docs/hooks), [MCP](https://antigravity.google/docs/mcp).
