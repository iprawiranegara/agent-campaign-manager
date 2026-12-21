import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, cpSync, existsSync, symlinkSync } from 'node:fs';
import { composeCodex } from '../scripts/compose-codex.mjs';

const root = join(import.meta.dirname, '..');
const name = 'codex-campaign-manager';
const read = file => readFileSync(file, 'utf8');
function scratch(t) {
  const parent = process.platform === 'win32' ? join(process.env.USERPROFILE, '.campaign-manager-tests') : '/tmp';
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(join(parent, 'campaign-component-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('fresh and repeat preparation isolate the persistent component to Codex', t => {
  const dir = scratch(t);
  const run = (action, ...args) => {
    const p = spawnSync(process.execPath, [join(root, 'scripts/setup.mjs'), action, '--state-dir', join(dir, 'state'), ...args], { encoding: 'utf8' });
    assert.equal(p.status, 0, p.stderr);
  };
  run('init');
  for (const [client, sub] of [['codex', 'plugin'], ['codex', 'plugin'], ['claude', 'plugin'], ['antigravity', 'agent-campaign-manager'], ['hermes', 'hermes']]) {
    const out = mkdtempSync(join(dir, 'build-'));
    const output = join(out, 'install');
    run(client, '--output', output, ...(client === 'hermes' ? ['--hermes-home', join(out, 'profile')] : []));
    const skills = join(output, sub, 'skills');
    const lead = join(skills, 'campaign-orchestrator', 'SKILL.md');
    if (client !== 'codex') {
      assert.equal(existsSync(join(skills, name)), false);
      if (existsSync(lead)) assert.equal(read(lead), read(join(root, 'plugin', 'skills', 'campaign-orchestrator', 'SKILL.md')));
      continue;
    }
    assert.equal(read(lead).split('## Codex campaign mode').length, 2);
    for (const path of ['SKILL.md', 'references/assurance.md', 'references/recovery.md']) {
      assert.equal(read(join(skills, name, path)), read(join(root, 'adapters', 'codex', 'skills', name, path)));
    }
  }
});

test('reject incomplete, redirected and duplicate inputs without touching a prior installation', t => {
  const dir = scratch(t);
  const shared = join(dir, 'shared');
  const source = join(dir, 'specialized');
  const output = join(dir, 'out');
  cpSync(join(root, 'plugin', 'skills'), shared, { recursive: true });
  cpSync(join(root, 'adapters', 'codex', 'skills'), source, { recursive: true });
  const build = () => composeCodex(shared, source, output);
  build();
  const prior = read(join(output, name, 'SKILL.md'));
  assert.throws(build, /already exists/);
  const fresh = join(dir, 'next');
  cpSync(join(source, name), join(shared, name), { recursive: true });
  assert.throws(() => composeCodex(shared, source, fresh), /duplicate/);
  rmSync(join(shared, name), { recursive: true });
  const ref = join(source, name, 'references', 'recovery.md');
  rmSync(ref);
  assert.throws(() => composeCodex(shared, source, fresh), /ENOENT/);
  if (process.platform !== 'win32') {
    symlinkSync(join(output, name, 'SKILL.md'), ref);
    assert.throws(() => composeCodex(shared, source, fresh), /symlink/);
  }
  assert.equal(existsSync(fresh), false);
  assert.equal(read(join(output, name, 'SKILL.md')), prior);
});
