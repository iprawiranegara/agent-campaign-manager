import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

export function resolveBindingDir(env = process.env) {
  for (const [key, suffix] of [["CAMPAIGN_BINDING_DIR", null], ["PLUGIN_DATA", "bindings"]]) {
    const raw = env[key];
    if (typeof raw === "string" && raw.trim() !== "" && isAbsolute(raw.trim())) {
      const base = resolve(raw.trim());
      return suffix ? join(base, suffix) : base;
    }
  }
  const runtimeDir = typeof env.XDG_RUNTIME_DIR === "string" && env.XDG_RUNTIME_DIR.trim() !== "" && isAbsolute(env.XDG_RUNTIME_DIR.trim())
    ? resolve(env.XDG_RUNTIME_DIR.trim())
    : tmpdir();
  const uid = typeof process.getuid === "function" ? String(process.getuid()) : "user";
  return join(runtimeDir, `agent-campaign-manager-bindings-${uid}`);
}

export function ensurePrivateBindingDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = lstatSync(dir);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error(`Binding directory must be a real directory: ${dir}`);
  }
  try {
    chmodSync(dir, 0o700);
  } catch {
    // Best effort on filesystems without POSIX permissions.
  }
  return dir;
}

export function conversationKey(conversationId) {
  return createHash("sha256").update(String(conversationId)).digest("hex");
}

export function bindingFilePath(dir, conversationId) {
  return join(dir, `${conversationKey(conversationId)}.json`);
}

export function hookStateFilePath(dir, conversationId) {
  return join(dir, `${conversationKey(conversationId)}.hook.json`);
}

export function readSafeJson(path) {
  try {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink() || !stat.isFile()) return null;
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

export function writeAtomicJson(path, value) {
  const dir = resolve(path, "..");
  ensurePrivateBindingDir(dir);
  const temp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
  try {
    chmodSync(temp, 0o600);
  } catch {
    // Best effort on filesystems without POSIX permissions.
  }
  renameSync(temp, path);
}

export function removeFileQuiet(path) {
  try {
    const stat = lstatSync(path);
    if (!stat.isSymbolicLink() && stat.isFile()) unlinkSync(path);
  } catch {
    // Ignore missing or already-removed files.
  }
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

export function transcriptPathFromArtifactsDir(artifactsDir) {
  if (typeof artifactsDir !== "string" || artifactsDir.trim() === "" || !isAbsolute(artifactsDir.trim())) {
    return null;
  }
  const base = resolve(artifactsDir.trim());
  for (const name of ["transcript_full.jsonl", "transcript.jsonl"]) {
    const candidate = join(base, ".system_generated", "logs", name);
    try {
      const stat = lstatSync(candidate);
      if (!stat.isSymbolicLink() && stat.isFile()) return candidate;
    } catch {
      // Try next candidate.
    }
  }
  return null;
}

export function parseTimestampMs(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Date.parse(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

export function scanCheckpointsInTranscript(transcriptPath) {
  if (typeof transcriptPath !== "string" || transcriptPath.trim() === "" || !existsSync(transcriptPath)) {
    return [];
  }
  let stat;
  try {
    stat = lstatSync(transcriptPath);
  } catch {
    return [];
  }
  if (stat.isSymbolicLink() || !stat.isFile()) return [];
  const text = readFileSync(transcriptPath, "utf8");
  const checkpoints = [];
  let lineIndex = 0;
  for (const line of text.split(/\r?\n/u)) {
    lineIndex += 1;
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry?.source === "SYSTEM" && entry?.type === "CHECKPOINT") {
      const stepIndex = Number.isInteger(entry.step_index) ? entry.step_index : lineIndex;
      const createdAt = typeof entry.created_at === "string" ? entry.created_at : null;
      checkpoints.push({
        step_index: stepIndex,
        created_at: createdAt,
        created_at_ms: parseTimestampMs(createdAt),
      });
    }
  }
  return checkpoints;
}

export function latestCheckpointInTranscript(transcriptPath, { beforeMs = null } = {}) {
  let best = null;
  for (const cp of scanCheckpointsInTranscript(transcriptPath)) {
    if (beforeMs !== null && cp.created_at_ms !== null && cp.created_at_ms >= beforeMs) continue;
    if (!best || cp.step_index >= best.step_index) best = cp;
  }
  return best;
}
