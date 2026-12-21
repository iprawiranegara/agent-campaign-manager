# Binding, recovery and handoff

A reminder is a pointer. On compaction retain a valid binding; do not reconstruct the entire ledger. Each fresh process or unbound writer must use campaign-discovery, inspect the selected identity, explicitly bind its own run and check campaign_status and campaign_preflight. Use the host's actual thread identity. Never borrow the parent's credentials or label a writer as someone else. Stop affected writes on mismatch, incomplete preflight, lost authority or missing access.

- Serialize routine writes. Use the returned version for the next operation. On a version conflict refresh once and retry once only if still authorized and necessary.
- For an uncertain write, check the affected state and receipt ID. Compare the package, producer and evidence before treating an existing receipt as the same submission. A mismatch is a conflict. Never replay an unresolved write.
- Follow the installed tool contract: use campaign_sections and its cursors when available, otherwise inspect the relevant records via the installed status view. Use targeted reads during work and complete the required review before closure.
- If the secretary cannot write, preserve pending evidence and alert the lead. Permit direct producer submission only within the existing rules. Do not claim a ledger update until confirmed.
- Before replacing the secretary, unbind or terminate the prior writer and confirm retirement. Suspend routine writes if uncertain. A new binding does not revoke the old one.
- Transfer the original objective, identity, last verified version, current owners, package and receipt IDs, outstanding evidence, decisions, limitations, blockers and next action. Recheck authority and recent changes before resuming. Keep the prior owner's accepted evidence available.
