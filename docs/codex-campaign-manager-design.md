# Codex Campaign Manager: technical design

**Status: design and verification criteria.** This is the design for the [product specification](codex-campaign-manager-spec.md). Paths under `adapters/codex/` are maintained in this repository. Existing interfaces are described in [Architecture](architecture.md), [Usage](usage.md) and [Codex setup](install-codex.md).

## 1. Component boundary

Keep one repository, one plugin identity and one ledger. Use `codex-campaign-manager` as a Codex skill name, not a second marketplace registration. Codex supplies execution, agent messages and waits. The skill tells the lead how to use them. The MCP server records state. It neither schedules agents nor authorizes a model to act.

| Owner | Maintained content |
| --- | --- |
| Shared core and MCP server | Identity, scope, lifecycle, work packages, receipts, version checks, bounded responses and reminders. No client-specific logic. |
| Shared campaign skills | Discovery, binding, preflight, applicable research or engineering checks, reconciliation and closure. |
| Codex component | Activation, flat team, direct reporting, secretary duties, evidence reuse, recovery and usage discipline. |
| Host or owner | Model availability, effort, budget, approvals, reviewer preference and any stricter rules. |
| Generated installation and cache | Reproducible outputs only. Never the sole copy of a policy. |

The default workflow must work without personal instruction files or a private team-management skill. If local instructions also define a secretary, use the same role and writer. Do not start a second one.

## 2. Package once, select by client

Today [setup.mjs](../scripts/setup.mjs) copies the plugin tree for multiple clients and copies shared skills into the Hermes installation. Putting a Codex-only skill in the shared skill directory would distribute it to other clients.

Source layout:

```text
plugin/skills/                              shared campaign procedures
adapters/codex/skills/codex-campaign-manager/
  SKILL.md                                  activation, roles and dispatch
  references/assurance.md                   evidence and change-impact rules
  references/recovery.md                    handoff and recovery cases
```

1. Move Codex-only secretary instructions out of the six shared procedures into this component. Preserve the shared default: the producer supplies evidence and the parent reconciles it. Allow a client-designated recorder to submit attributed evidence only where permitted. Keep direct attestation when required. Compatibility aliases remain routing notes.
2. Include the new source directory in the root package file allowlist. In the Codex branch of setup, copy the component into the prepared plugin's `skills/codex-campaign-manager/`. Add a short routing instruction to the **generated** Codex orchestrator for activation, including resume. Give the component a distinct discovery description. Load detailed references only on demand.
3. Build from the same version of both sources into a fresh output directory. Reject missing sources, duplicate skill names, symlinks or conflicting destinations. Do not append guidance to an existing installation. Validate the output before switching the registered copy. Preserve the existing plugin name, MCP descriptor, state path and approval process.
4. Any downstream sync that replaces adapter skills must use the same composition step. A blind copy of shared skills loses the component. A distributor that cannot compose both sources must leave the working Codex installation intact. Updating other clients must not regenerate Codex from their payload.
5. Check the packed archive as well as a checkout. Generate all client outputs in isolation. Codex must contain exactly one component and one routing instruction. Other clients must contain neither the component nor Codex staffing mandates. Repeat preparation and compare skill paths and content. Roll back with the previous prepared plugin and its source version, without reverting ledger events.

This approach adds one maintained skill. It avoids forking every shared procedure and does not rely on the client resolving duplicate skill names in a particular order.

## 3. Activation and message flow

The lead reads the owner's objective and local constraints. Use the existing discovery, detail, explicit binding, status and preflight sequence. A fresh process starts unbound. Verify campaign ID, identity digest, current version, authority, protected state and permitted next action. Follow incomplete preflight instructions before proceeding.

Use a documented host signal or explicit owner declaration for persistence. The profile of the MCP server identifies a client, not the current execution mode. Do not add a guessed persistence flag. Activate for the lead only. Workers receive a bounded role, the verbatim objective, scope, evidence requirements and stop conditions. Never recurse into team setup from a worker.

| Capability unavailable | Behavior |
| --- | --- |
| Persistent signal | Keep the ordinary workflow unless the owner explicitly activates executive delegation. |
| Direct peer messaging | Send one compact result to the lead for forwarding, or share an authorized evidence reference. Avoid a polling substitute. |
| Worker capacity or required worker model | Do not silently substitute. Follow local restrictions. If permitted, offer the ordinary workflow; otherwise stop affected work. |
| Secretary cannot bind or write | Retain pending evidence. Use an authorized direct producer receipt only if allowed. Report the gap and do not claim a ledger update. |
| Usage counters | Skip numerical claims. Check for repeated work at existing milestones. |

Normal path for a bounded package:

```text
Lead       -> Secretary   approved assignment, boundaries and checks
Secretary  -> Ledger      register package, return its ID
Lead       -> Worker      assignment and package ID
Worker     -> Secretary   outcome, producer, evidence references, blockers
Auditor    -> Secretary   independent findings and coverage, when needed
Secretary  -> Lead        decision needed, evidence IDs, remaining limits
Lead       -> Ledger      reconcile after inspecting decisive evidence
Secretary  -> Handoff     reference the actual decision and outstanding work
```

Use direct peer consultation for routine dependencies. The lead retains task assignment, owner communication, conflict resolution and closure. Workers can raise urgent issues immediately. The secretary waits for events, avoids duplicate progress entries and never changes scope. A lead reviews required diffs and tests without rerunning them by default.

## 4. Evidence and acceptance

Use the existing project record as the source for technical evidence. The secretary maintains an index through ordinary receipts and their references. No new table, mandatory parallel register or background service is required.

For each material conclusion, identify the scope, stable source revision or content digest, relevant inputs and dependencies, producer, auditor, evidence inspected, result, limitations and any prior evidence reused. Include only fields that matter to that conclusion. Link a longer record if necessary. Keep owner decisions distinct from reviewer recommendations.

Example of a proposed convention using existing receipt fields. The values are illustrative. The recorder writes under its own bound run and supplies the actual current version.

```json
{
  "actor": "secretary-1",
  "run_id": "run-secretary-1",
  "expected_version": 12,
  "work_package_id": "export-check",
  "receipt_id": "example-campaign:export-check:review-2",
  "kind": "review",
  "status": "COMPLETED",
  "data": {
    "summary": "Reviewer B reproduced unit conversion on revision 42 using dataset D3. Browser display excluded. See review-2.",
    "artifacts": [{
      "artifact_id": "review-2",
      "path": "reviews/export-42.md",
      "risk": "standard",
      "creator": "reviewer-b"
    }]
  }
}
```

The [core receipt normalizer](../plugin/packages/campaign-core/src/core.mjs) selects supported fields. Do not rely on arbitrary keys such as `data.producer`. Use the artifact creator, summary and referenced record. The event actor identifies the recorder. A completed review can contain adverse findings. It does not accept the implementation.

The lead checks the evidence and calls `campaign_reconcile` with the outcome and concise references to the accepted scope, receipts and limitations. A new review of an existing package must not erase the earlier disposition. If work reopens, require fresh completed evidence before accepting it again. Use a distinct follow-up package when the original remains valid and the new work has a different scope.

**Trust boundary:** actor labels and role separation are procedural. A version check prevents a stale mutation, not a competing writer with a current version. Do not claim authenticated authorship, an exclusive database lease or server-enforced parent privileges.

## 5. Decide what to recheck

At a meaningful milestone, identify the candidate and the claim being made. Let the independent reviewer choose evidence beyond the producer's selection. Record any limits on access. Consolidate findings and compatible fixes before repeating broad checks.

For each prior conclusion:

1. Compare the candidate with the accepted revision, including source data, configuration, interfaces and dependencies relevant to that conclusion.
2. Carry forward unaffected evidence with its original limits and a reference to the earlier decision. Do not label inherited evidence as a fresh reproduction.
3. For a local change, check the correction and affected consumers. For a changed shared assumption, trace dependents and widen review only as far as the impact warrants. If impact is unclear, record which claim remains unsupported.
4. Check integration at the delivered versions. Acceptance of individual components does not prove that the combination works. Require authorized consumer evidence where applicable.

For example, correcting a column heading calls for checking its meaning and rendering. Changing the conversion behind it also affects totals and exports. The same changed file count can justify very different checks.

## 6. Recovery, cost and closeout

- Give each distinct submission a stable campaign-scoped receipt ID. For a version conflict refresh once, check whether the intended change still applies and retry at most once. After a lost acknowledgement inspect the receipt and affected state first. A matching ID with different evidence is a conflict. Never replay an unresolved write.
- On compaction use the bounded reminder as a pointer. Inspect relevant records as needed. On restart bind explicitly. Never infer authority from a reminder. Keep the installed response and reminder budgets. Follow section pagination when supported; otherwise use the installed status view.
- Before replacing the secretary, unbind or terminate the prior writer and confirm retirement. If uncertain, suspend routine writes. Transfer campaign identity, last verified version, current owners, package and receipt IDs, pending submissions, accepted references, blockers and next decisions. The replacement verifies its own binding and preflight before writing.
- At an existing milestone, compare work completed with lead activity, repeated builds, worker churn and review rounds. Reassign recurring execution or batch related checks when warranted. Never discard an applicable safety or acceptance check to meet a cost target.
- For closure, follow the shared finish procedure, including full required section review. Summarize delivery, evidence and inheritance, owner decisions and remaining limitations in one report. Use full or qualified closure only when its existing conditions hold. The parent performs closure.

## 7. Verification before release

| Exercise | Evidence needed |
| --- | --- |
| Clean package and upgrade | Dry-run archive includes component and references. Fresh and repeat preparations agree. Removing the source in a disposable copy fails safely. Rollback restores prior skill discovery. |
| Client isolation | Fresh Codex discovery finds and selects the component for an eligible scenario. Ordinary Codex does not staff a team. Prepared Claude Code, Hermes and Antigravity outputs retain the shared workflow. |
| Native team | On a supported host, show one lead, one secretary and a worker reporting directly without a lead relay. Verify no nested spawn, correct attribution and parent reconciliation. Exercise the missing-peer fallback separately. |
| Disposable ledger | Separate thread bindings, stale version, duplicate receipt, unknown outcome, missing evidence, old-writer retirement and replacement. Inspect receipts and decisions after explicit rebind. |
| Assurance | A reviewer restricted to excerpts reports limited scope. A local correction retains unrelated acceptance. A shared-input change revisits consumers. Verify fresh evidence after reopening and honest final coverage. |
| Efficiency | Compare equivalent milestones using the specification's measures. Report differences in scope or missing counters. Do not infer quota savings from tool counts alone. |

Use synthetic records and isolated state. Distinguish package checks, scripted protocol tests and observed native behavior. A successful discovery check alone cannot certify autonomous role selection. Do not publish private campaign files, prompts, host paths or account data.
