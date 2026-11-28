import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { createStore } from '../packages/campaign-core/src/core.mjs';

const root = join(import.meta.dirname, '..');
const serverPath = join(root, 'packages/mcp-server/src/server.mjs');
const agyHookPath = join(root, 'packages/mcp-server/src/antigravity-hook.mjs');

async function seed() {
  const dir = await mkdtemp(join(tmpdir(), 'campaign-harness-'));
  const scope = join(dir, 'scope'); await mkdir(scope);
  const stateDir = join(dir, 'state');
  const store = createStore({ stateDir, allowCreate: true });
  const alpha = store.create({ campaign_id: 'alpha-harness', objective: 'Harness-neutral objective', scope_roots: [scope], actor: 'owner' });
  store.dispose();
  return { dir, stateDir, alpha };
}

function start(env) {
  const child = spawn(process.execPath, [serverPath], { cwd: tmpdir(), env: { ...process.env, CODEX_CAMPAIGN_CONTEXT_HOOKS: '', CAMPAIGN_HARNESS: '', CAMPAIGN_CONTEXT_HOOKS: '', ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  const pending = new Map(); let serial = 0; let stderr = '';
  child.stderr.on('data', b => { stderr += b; });
  createInterface({ input: child.stdout }).on('line', line => { const m = JSON.parse(line); pending.get(m.id)?.(m); pending.delete(m.id); });
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const id = ++serial; const t = setTimeout(() => reject(new Error('timeout ' + stderr)), 8000);
    pending.set(id, m => { clearTimeout(t); resolve(m); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const value = async (name, args = {}, meta) => (await rpc('tools/call', { name, arguments: args, ...(meta ? { _meta: meta } : {}) })).result.structuredContent;
  const stop = () => new Promise(r => {
    if (child.exitCode !== null || child.signalCode !== null) return r();
    child.once('exit', r);
    child.stdin.end();
    setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM'); }, 2000).unref();
  });
  return { child, rpc, value, stop, stderr: () => stderr };
}

function exitOf(env) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [serverPath], { env: { ...process.env, CODEX_CAMPAIGN_CONTEXT_HOOKS: '', CAMPAIGN_HARNESS: '', CAMPAIGN_CONTEXT_HOOKS: '', ...env }, stdio: ['pipe', 'ignore', 'pipe'] });
    let err = ''; child.stderr.on('data', b => { err += b; });
    child.on('exit', code => resolve({ code, err }));
  });
}

const bindArgs = (a) => ({ campaign_id: a.campaign_id, identity_digest: a.identity_digest, expected_version: a.version, actor: 'owner', run_id: 'run-1', thread_id: 'forged-thread', client: 'forged-client' });

test('claude profile: per-process identity, real harness name, reminder after compaction', async () => {
  const { dir, stateDir, alpha } = await seed();
  const a = start({ CODEX_RESEARCH_CAMPAIGN_STATE_DIR: '', CAMPAIGN_STATE_DIR: stateDir, CAMPAIGN_HARNESS: 'claude', CAMPAIGN_CONTEXT_HOOKS: '1' });
  const b = start({ CAMPAIGN_STATE_DIR: stateDir, CAMPAIGN_HARNESS: 'claude', CAMPAIGN_CONTEXT_HOOKS: '1' });
  try {
    const init = await a.rpc('initialize', {});
    assert.equal(init.result.serverInfo.name, 'agent-campaign-manager');
    const tools = (await a.rpc('tools/list', {})).result.tools.map(t => t.name);
    assert.ok(tools.includes('campaign_context_hook'));
    // Claude sends no thread id in _meta; calls must still work.
    const listed = await a.value('campaign_list', {}, { 'claudecode/toolUseId': 'toolu_x', progressToken: 1 });
    assert.equal(listed.campaigns.length, 1);
    const detail = await a.value('campaign_detail', { campaign_id: 'alpha-harness' });
    const bound = await a.value('campaign_bind', bindArgs(detail));
    assert.notEqual(bound.code, 'CAMPAIGN_RUNTIME_IDENTITY_REQUIRED', JSON.stringify(bound));
    const status = await a.value('campaign_status', {});
    assert.equal(status.bound_run.client, 'claude');
    assert.match(status.bound_run.thread_id, /^claude-process-[0-9a-f-]{36}$/);
    // Another process (another Claude session) is not bound.
    assert.equal((await b.value('campaign_status', {})).code, 'CAMPAIGN_NOT_BOUND');
    // Reminder: nothing before compaction, checkpoint after SessionStart(compact).
    const hook = async (event, extra = {}) => {
      const r = await a.value('campaign_context_hook', { event, ...extra });
      return r.hookSpecificOutput?.additionalContext ?? '';
    };
    assert.equal(await hook('PostToolUse'), '');
    const text = await hook('SessionStart', { source: 'compact' });
    assert.match(text, /Campaign: alpha-harness v/);
    assert.equal(await hook('PostToolUse'), '', 'unchanged reminder is suppressed');
    assert.equal(await hook('SessionStart', { source: 'startup' }), '');
    const after = createStore({ stateDir }); assert.equal(after.detail('alpha-harness').version, alpha.version); after.dispose();
  } finally { await a.stop(); await b.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('codex profile (new and legacy spelling) still requires native threadId', async () => {
  const { dir, stateDir } = await seed();
  for (const env of [{ CAMPAIGN_HARNESS: 'codex', CAMPAIGN_CONTEXT_HOOKS: '1' }, { CODEX_CAMPAIGN_CONTEXT_HOOKS: '1' }]) {
    const s = start({ CAMPAIGN_STATE_DIR: stateDir, ...env });
    try {
      assert.equal((await s.value('campaign_list', {})).code, 'CAMPAIGN_RUNTIME_IDENTITY_REQUIRED');
      assert.equal((await s.value('campaign_list', {}, { threadId: 't-1' })).campaigns.length, 1);
      const detail = await s.value('campaign_detail', { campaign_id: 'alpha-harness' }, { threadId: 't-1' });
      await s.value('campaign_bind', bindArgs(detail), { threadId: 't-1' });
      const status = await s.value('campaign_status', {}, { threadId: 't-1' });
      assert.equal(status.bound_run.client, 'codex');
      assert.equal(status.bound_run.thread_id, 't-1');
    } finally { await s.stop(); }
  }
  await rm(dir, { recursive: true, force: true });
});

test('default mode keeps the 14-tool contract and caller-supplied identity (Hermes)', async () => {
  const { dir, stateDir } = await seed();
  const s = start({ CAMPAIGN_STATE_DIR: stateDir });
  try {
    const tools = (await s.rpc('tools/list', {})).result.tools.map(t => t.name);
    assert.equal(tools.includes('campaign_context_hook'), false);
    assert.equal(tools.length, 14);
    const detail = await s.value('campaign_detail', { campaign_id: 'alpha-harness' });
    await s.value('campaign_bind', { ...bindArgs(detail), thread_id: 'hermes-route', client: 'hermes' });
    const status = await s.value('campaign_status', {});
    assert.equal(status.bound_run.client, 'hermes');
    assert.equal(status.bound_run.thread_id, 'hermes-route');
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('invalid harness configuration refuses to start', async () => {
  for (const env of [
    { CAMPAIGN_CONTEXT_HOOKS: '1' },
    { CAMPAIGN_HARNESS: 'Bad Name', CAMPAIGN_CONTEXT_HOOKS: '1' },
    { CODEX_CAMPAIGN_CONTEXT_HOOKS: '1', CAMPAIGN_HARNESS: 'claude' },
  ]) {
    const { code, err } = await exitOf(env);
    assert.equal(code, 2, JSON.stringify(env));
    assert.match(err, /agent-campaign-manager:/);
  }
});

function runAgyHook(payload, bindingDir) {
  const res = spawnSync(process.execPath, [agyHookPath], {
    env: { ...process.env, CAMPAIGN_BINDING_DIR: bindingDir },
    input: JSON.stringify(payload),
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, res.stderr);
  return JSON.parse(res.stdout);
}

const agyMeta = (convId, artifactsDir) => ({
  'antigravity.google/conversation_id': convId,
  ...(artifactsDir ? { 'antigravity.google/artifacts_dir': artifactsDir } : {}),
});

test('antigravity profile: conversation isolation, bridge permissions, checkpoint reminders, unbind, switch, terminal and cleanup', async () => {
  const { dir, stateDir, alpha } = await seed();
  const scope = join(dir, 'scope');
  const store = createStore({ stateDir });
  const beta = store.create({ campaign_id: 'beta-harness', objective: 'Second campaign', scope_roots: [scope], actor: 'owner' });
  store.dispose();

  const bindingDir = join(dir, 'bindings');
  const artifactsA = join(dir, 'brain-a');
  const transcriptA = join(artifactsA, '.system_generated', 'logs', 'transcript_full.jsonl');
  await mkdir(join(artifactsA, '.system_generated', 'logs'), { recursive: true });
  await writeFile(transcriptA, JSON.stringify({ step_index: 2, source: 'SYSTEM', type: 'CHECKPOINT', status: 'DONE', created_at: '2026-11-28T09:00:00Z' }) + '\n');

  const transcriptB = join(dir, 'brain-b-transcript.jsonl');
  await writeFile(transcriptB, JSON.stringify({ step_index: 5, source: 'SYSTEM', type: 'CHECKPOINT', status: 'DONE', created_at: '2026-11-28T11:00:00Z' }) + '\n');

  const s = start({ CAMPAIGN_STATE_DIR: stateDir, CAMPAIGN_HARNESS: 'antigravity', CAMPAIGN_CONTEXT_HOOKS: '1', CAMPAIGN_BINDING_DIR: bindingDir });
  try {
    const tools = (await s.rpc('tools/list', {})).result.tools.map(t => t.name);
    assert.equal(tools.length, 14);
    assert.equal(tools.includes('campaign_context_hook'), false);

    assert.equal((await s.value('campaign_list', {})).code, 'CAMPAIGN_RUNTIME_IDENTITY_REQUIRED');
    assert.deepEqual(runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir), {});

    const detailA = await s.value('campaign_detail', { campaign_id: alpha.campaign_id }, agyMeta('conv-a', artifactsA));
    const boundA = await s.value('campaign_bind', bindArgs(detailA), agyMeta('conv-a', artifactsA));
    assert.equal(boundA.bound_run.client, 'antigravity');
    assert.equal(boundA.bound_run.thread_id, 'conv-a');
    assert.equal((await s.value('campaign_status', {}, agyMeta('conv-b'))).code, 'CAMPAIGN_NOT_BOUND');

    const keyA = createHash('sha256').update('conv-a').digest('hex');
    const bindingFileA = join(bindingDir, `${keyA}.json`);
    assert.equal(existsSync(bindingFileA), true);
    if (process.platform !== 'win32') {
      assert.equal((await stat(bindingFileA)).mode & 0o777, 0o600);
    }

    assert.deepEqual(runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir), {});

    await writeFile(transcriptA, JSON.stringify({ step_index: 10, source: 'SYSTEM', type: 'CHECKPOINT', status: 'DONE', created_at: '2026-11-28T11:05:00Z' }) + '\n', { flag: 'a' });
    const first = runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir);
    const firstMsg = first.injectSteps?.[0]?.systemMessage?.systemMessage ?? '';
    assert.match(firstMsg, /\[Campaign checkpoint: read-only advisory; current bound campaign\]/);
    assert.match(firstMsg, /Campaign: alpha-harness v1/);
    assert.ok(firstMsg.length <= 2000);
    const afterRead = createStore({ stateDir });
    assert.equal(afterRead.detail('alpha-harness').version, alpha.version);
    afterRead.dispose();

    assert.deepEqual(runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir), {});

    await s.value('campaign_update', { expected_version: 1, actor: 'owner', lifecycle: 'ORIENTING' }, agyMeta('conv-a', artifactsA));
    const updated = runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir);
    assert.match(updated.injectSteps?.[0]?.systemMessage?.systemMessage ?? '', /Campaign: alpha-harness v2/);

    await writeFile(transcriptA, JSON.stringify({ step_index: 15, source: 'SYSTEM', type: 'CHECKPOINT', status: 'DONE', created_at: '2026-11-28T11:10:00Z' }) + '\n', { flag: 'a' });
    const second = runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir);
    assert.match(second.injectSteps?.[0]?.systemMessage?.systemMessage ?? '', /Campaign: alpha-harness v2/);

    assert.deepEqual(runAgyHook({ conversationId: 'conv-b', transcriptPath: transcriptB }, bindingDir), {});

    await s.value('campaign_unbind', {}, agyMeta('conv-a', artifactsA));
    assert.equal(existsSync(bindingFileA), false);
    const cleared = runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir);
    assert.match(cleared.injectSteps?.[0]?.systemMessage?.systemMessage ?? '', /\[Campaign reminder cleared\]/);
    assert.deepEqual(runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir), {});

    const detailB = await s.value('campaign_detail', { campaign_id: beta.campaign_id }, agyMeta('conv-a', artifactsA));
    await s.value('campaign_bind', bindArgs(detailB), agyMeta('conv-a', artifactsA));
    await writeFile(transcriptA, JSON.stringify({ step_index: 20, source: 'SYSTEM', type: 'CHECKPOINT', status: 'DONE', created_at: '2026-11-28T11:15:00Z' }) + '\n', { flag: 'a' });
    assert.match(runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir).injectSteps?.[0]?.systemMessage?.systemMessage ?? '', /Campaign: beta-harness v1/);

    await s.value('campaign_unbind', {}, agyMeta('conv-a', artifactsA));
    const detailA2 = await s.value('campaign_detail', { campaign_id: alpha.campaign_id }, agyMeta('conv-a', artifactsA));
    await s.value('campaign_bind', bindArgs(detailA2), agyMeta('conv-a', artifactsA));
    const switchedCleared = runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir);
    assert.match(switchedCleared.injectSteps?.[0]?.systemMessage?.systemMessage ?? '', /\[Campaign reminder cleared\]/);
    assert.match(switchedCleared.injectSteps?.[0]?.systemMessage?.systemMessage ?? '', /binding changed/i);
    assert.deepEqual(runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir), {});

    await writeFile(transcriptA, JSON.stringify({ step_index: 25, source: 'SYSTEM', type: 'CHECKPOINT', status: 'DONE', created_at: '2026-11-28T11:20:00Z' }) + '\n', { flag: 'a' });
    assert.match(runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir).injectSteps?.[0]?.systemMessage?.systemMessage ?? '', /Campaign: alpha-harness v2/);
    await s.value('campaign_abandon', { expected_version: 2, actor: 'owner', run_id: 'run-1', reason: 'done' }, agyMeta('conv-a', artifactsA));
    const terminalCleared = runAgyHook({ conversationId: 'conv-a', transcriptPath: transcriptA }, bindingDir);
    assert.match(terminalCleared.injectSteps?.[0]?.systemMessage?.systemMessage ?? '', /terminal/i);
  } finally {
    await s.stop();
  }

  const s2 = start({ CAMPAIGN_STATE_DIR: stateDir, CAMPAIGN_HARNESS: 'antigravity', CAMPAIGN_CONTEXT_HOOKS: '1', CAMPAIGN_BINDING_DIR: bindingDir });
  const detailB2 = await s2.value('campaign_detail', { campaign_id: beta.campaign_id }, agyMeta('conv-c', artifactsA));
  await s2.value('campaign_bind', bindArgs(detailB2), agyMeta('conv-c', artifactsA));
  const keyC = createHash('sha256').update('conv-c').digest('hex');
  const bindingFileC = join(bindingDir, `${keyC}.json`);
  assert.equal(existsSync(bindingFileC), true);
  await s2.stop();
  assert.equal(existsSync(bindingFileC), false);

  await writeFile(bindingFileC, JSON.stringify({ schema: 1, harness: 'antigravity', conversation_id: 'conv-c', campaign_id: 'beta-harness', identity_digest: detailB2.identity_digest, run_id: 'run-1', binding_token: 'tok', state_dir: stateDir, pid: 99999999, server_epoch: 'x', bound_at: new Date().toISOString(), bound_checkpoint_step: 25 }));
  assert.deepEqual(runAgyHook({ conversationId: 'conv-c', transcriptPath: transcriptA }, bindingDir), {});
  assert.equal(existsSync(bindingFileC), false);

  await rm(dir, { recursive: true, force: true });
});
