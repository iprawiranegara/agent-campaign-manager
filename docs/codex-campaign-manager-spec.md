# Codex Campaign Manager: product specification

**Status: component specification.** This document describes a component of Agent Campaign Manager. It does not announce a release. See the [technical design](codex-campaign-manager-design.md) and [current campaign workflow](usage.md).

## Purpose

A lead can delegate most of the work yet spend much of a long session reading raw output, relaying messages and repeating checks. A large collection of review notes can still leave the owner unable to tell which conclusions apply to the delivered version.

The Codex component should reduce the lead's routine work and let the owner answer three questions at any checkpoint:

1. What has been accepted, against which version and evidence?
2. What changed after acceptance, and which conclusions does that affect?
3. Which decisions or checks still stand between the current result and the original objective?

The component uses the existing plugin, campaign identity, ledger and MCP tools. It has no separate service, database, model subscription or telemetry collector. No other client must adopt Codex staffing rules.

## When the rules apply

| Situation | Required behavior |
| --- | --- |
| Ordinary task without a campaign | No campaign creation, staffing or reporting merely because the plugin is installed. |
| Ordinary bound campaign | Keep the standard workflow unless the owner explicitly requests executive delegation (also called Octopus Mode). |
| Persistent Codex work with an active campaign | Use executive delegation when persistence is explicitly signaled by the host or declared by the owner. Never infer it from elapsed time, a model name or an available tool. |
| Missing capability | State the specific limitation and use the permitted fallback in the design. Never present an ordinary session as a staffed persistent one. |

Owner instructions, the charter, repository controls and required approvals still apply. Persistent execution grants no new permission. Stop at the requested outcome, including any agreed monitoring. A time window is not a minimum duration.

## Operating requirements

**R1. One lead and a flat team.** The lead defines work packages, assigns owners, resolves conflicts, reviews decisive evidence and reconciles results. Workers do not spawn workers. Delegate complete outcomes, including sequential work suited to a single worker. The lead may perform a small cheaper operation, use a lead-only capability or inspect consequential evidence directly. Use models and reasoning settings allowed by local policy. Do not prescribe a provider, model, team size or review count.

**R2. Stable responsibility.** Route follow-ups and regressions to the existing owner while its context remains useful. Add or replace a worker for distinct expertise, independence, useful concurrency, unavailable capacity or exhausted context. Transfer open decisions and evidence references on replacement. Changing phases alone does not require a new team.

**R3. One dedicated secretary per staffed executive campaign.** The secretary maintains authorized ledgers, records evidence and prepares handoffs. It has no implementation, audit, assignment or acceptance duties. Workers report material changes directly to it when peer messaging is available. Urgent decisions go to the lead. The secretary records who produced each result and who accepted it. It must not turn a proposal into an owner decision.

**R4. Bound attention.** Wait for meaningful events rather than repeatedly checking workers. Keep raw logs with the producer. Send concise evidence references, decisions needed and blockers. Use existing mandatory status, preflight and closeout checks. Do not replay all evidence after compaction. At milestones, use available usage data to identify duplicate work or disproportionate lead activity. Do not add a polling loop to measure savings.

**R5. Distinguish feedback from independent assurance.** A reviewer can critique selected excerpts during development. For an independent conclusion the auditor must be separate from the producer and able to select relevant evidence, including dependencies and contrary examples. Prefer read-only access. Reproduce in isolation when execution is necessary and authorized. Record limits when evidence is unavailable. A different model alone does not confer independence.

**R6. Accept stable results progressively.** Choose review boundaries by consequence and dependency, not by elapsed time. Consolidate compatible fixes before broad verification. Use focused tests during iteration. For research, distinguish source fidelity, arithmetic, applicability and owner choices. For engineering, distinguish source review, integration and observed consumer behavior. Inspect cross-component behavior when combining accepted parts. Do not require an external audit for every edit.

**R7. Carry forward only applicable conclusions.** Retain accepted evidence for its stated scope while relevant inputs, dependencies and assumptions remain valid. Reassess affected claims after material changes, conflicting evidence or owner direction. Record what changed, what remains valid and why. A changed shared dependency can invalidate work in untouched files. Missing coverage is a limit on the claim, not proof of a defect.

**R8. Resume and finish from records.** Preserve objective, outstanding scope, accepted baselines, original evidence, limitations and decisions across handoffs. Provide one closeout with delivery against the objective, assurance coverage, owner decisions and residual work. Distinguish independently checked, inherited, producer-tested and unchecked results. Existing closure rules govern the final disposition.

## Acceptance examples

| Scenario | Observable result |
| --- | --- |
| An owner corrects a requirement mid-run | The affected worker receives the change. Unrelated work and accepted decisions survive. |
| Two workers finish while the lead waits | Results reach the secretary without a lead relay when supported. Each submission is recorded once. Neither is automatically accepted. |
| An auditor receives excerpts only | The receipt identifies limited review. It does not claim independent coverage of omitted sources. |
| A label changes after acceptance | Verify the affected display and any meaning or unit it conveys. Keep unrelated calculation evidence. |
| A shared conversion changes | Identify consumers and repeat affected checks, even if their source files did not change. |
| A session restarts after a lost write acknowledgement | Verify identity and inspect the existing receipt before retrying. No duplicate or guessed acceptance. |
| A plugin update is prepared for several clients | The Codex component survives regeneration and is absent from other clients' installed skills. |

## Evaluation

Compare similar completed milestones, with the same scope and assurance requirements. Record lead responses, uncached and cached input, output, worker effort, review rounds and repeated checks when available. Include coordination and recovery. Report external review separately. A lower lead count alone does not demonstrate lower total cost. Report missing evidence, reopened defects and elapsed time alongside any claimed improvement. No collection of private transcripts is required.
