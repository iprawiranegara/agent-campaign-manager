---
name: campaign-closeout
description: Compatibility note for old prompts that mention campaign closeout.
---

# Retired close instruction

Use `campaign-finish` for normal closure and `campaign_abandon` for intentional termination. `campaign_close` is retired and returns `DEPRECATED_TOOL` with `mutated: false`.

## Codex only: Octopus Mode with an active campaign

The Secretary prepares handoff records only. The parent follows campaign-finish.
