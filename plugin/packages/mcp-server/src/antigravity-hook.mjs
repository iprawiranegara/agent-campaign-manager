#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createStore } from "../../campaign-core/src/core.mjs";
import {
  bindingFilePath,
  hookStateFilePath,
  isPidAlive,
  latestCheckpointInTranscript,
  parseTimestampMs,
  readSafeJson,
  removeFileQuiet,
  resolveBindingDir,
  writeAtomicJson,
} from "./binding-bridge.mjs";
import { renderReminder } from "./hook-context.mjs";

const TERMINAL = new Set(["CLOSED", "CLOSED_QUALIFIED", "ABORTED"]);

function inject(text) {
  return text ? { injectSteps: [{ systemMessage: { systemMessage: text } }] } : {};
}

export function handleAntigravityHook(payload, env = process.env) {
  const conversationId = payload?.conversationId;
  if (typeof conversationId !== "string" || !conversationId.trim() || conversationId.length > 200) {
    return {};
  }
  const bindingDir = resolveBindingDir(env);
  const bindingPath = bindingFilePath(bindingDir, conversationId);
  const statePath = hookStateFilePath(bindingDir, conversationId);

  const binding = readSafeJson(bindingPath);
  let hookState = readSafeJson(statePath);

  if (!binding && !hookState?.digest) {
    return {};
  }

  const invalidate = (reason, { removeState = false } = {}) => {
    const hadContext = Boolean(hookState?.digest);
    if (removeState) {
      removeFileQuiet(statePath);
    } else {
      writeAtomicJson(statePath, {
        key: hookState?.key ?? null,
        active: false,
        digest: null,
        last_checkpoint_step: Number.isInteger(hookState?.last_checkpoint_step) ? hookState.last_checkpoint_step : -1,
      });
    }
    return hadContext
      ? inject(
          "[Campaign reminder cleared]\n" +
            reason +
            " Earlier campaign reminders do not authorize work. Explicit binding is required.",
        )
      : {};
  };

  if (!binding) {
    return invalidate("This conversation is unbound.", { removeState: true });
  }
  if (
    binding.schema !== 1 ||
    binding.harness !== "antigravity" ||
    binding.conversation_id !== conversationId ||
    !binding.binding_token ||
    !binding.campaign_id ||
    !binding.state_dir
  ) {
    return invalidate("The current binding identity is unavailable.");
  }
  if (!isPidAlive(binding.pid)) {
    removeFileQuiet(bindingPath);
    return invalidate("The campaign server session ended.", { removeState: true });
  }

  const key = JSON.stringify([binding.campaign_id, binding.run_id, binding.binding_token]);
  const boundAtMs = parseTimestampMs(binding.bound_at);
  const flooredBoundAtMs = boundAtMs === null ? null : Math.floor(boundAtMs / 1000) * 1000;
  let stateChanged = false;
  let switchedBindingWithActiveContext = false;

  if (!hookState || hookState.key !== key) {
    const hadContext = Boolean(hookState?.digest);
    let baselineStep = -1;
    if (Number.isInteger(binding.bound_checkpoint_step)) {
      baselineStep = binding.bound_checkpoint_step;
    } else if (flooredBoundAtMs !== null) {
      const prior = latestCheckpointInTranscript(payload.transcriptPath, { beforeMs: flooredBoundAtMs });
      if (prior) baselineStep = prior.step_index;
    }
    hookState = {
      key,
      active: false,
      digest: null,
      last_checkpoint_step: baselineStep,
    };
    stateChanged = true;
    if (hadContext) switchedBindingWithActiveContext = true;
  }

  const checkpoint = latestCheckpointInTranscript(payload.transcriptPath);
  const baseline = Number.isInteger(hookState.last_checkpoint_step) ? hookState.last_checkpoint_step : -1;
  const hasTimestampGate = Number.isInteger(binding.bound_checkpoint_step) || flooredBoundAtMs === null;
  const checkpointAfterBind =
    checkpoint !== null &&
    checkpoint.step_index > baseline &&
    (hasTimestampGate || checkpoint.created_at_ms === null || checkpoint.created_at_ms >= flooredBoundAtMs);

  if (switchedBindingWithActiveContext && !checkpointAfterBind) {
    writeAtomicJson(statePath, hookState);
    return inject(
      "[Campaign reminder cleared]\nThe campaign binding changed. Earlier campaign reminders do not authorize work. Explicit binding is required.",
    );
  }

  if (checkpointAfterBind) {
    hookState.active = true;
    hookState.digest = null;
    hookState.last_checkpoint_step = checkpoint.step_index;
    stateChanged = true;
  }

  if (!hookState.active) {
    if (stateChanged) writeAtomicJson(statePath, hookState);
    return {};
  }

  let store;
  try {
    store = createStore({ stateDir: binding.state_dir, allowCreate: false });
    const status = store.detail(binding.campaign_id);
    if (status.identity_digest !== binding.identity_digest) {
      return invalidate("The campaign binding identity could not be verified.");
    }
    if (TERMINAL.has(status.lifecycle)) {
      return invalidate("The bound campaign is terminal.");
    }
    const text = renderReminder(status);
    if (!text) {
      return invalidate("A bounded current reminder is unavailable.");
    }
    const digest = createHash("sha256").update(text).digest("hex");
    if (digest === hookState.digest) {
      if (stateChanged) writeAtomicJson(statePath, hookState);
      return {};
    }
    hookState.digest = digest;
    writeAtomicJson(statePath, hookState);
    return inject(text);
  } catch {
    return invalidate("Current campaign state could not be read.");
  } finally {
    try {
      store?.dispose();
    } catch {
      // Best-effort close.
    }
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (invokedPath && pathToFileURL(invokedPath).href === import.meta.url) {
  let output = {};
  try {
    const raw = readFileSync(0, "utf8");
    const payload = raw.trim() ? JSON.parse(raw) : {};
    output = handleAntigravityHook(payload, process.env);
  } catch {
    output = {};
  }
  process.stdout.write(`${JSON.stringify(output)}\n`);
}
