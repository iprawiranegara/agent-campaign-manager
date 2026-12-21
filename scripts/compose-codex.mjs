import { cpSync, existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const name = 'codex-campaign-manager';
const route = [
  '## Codex campaign mode',
  '',
  'On entry or resume, after binding and preflight, use codex-campaign-manager for an active campaign only when the host or owner explicitly indicates persistent mode or the owner requests executive delegation (Octopus Mode). In that mode the designated secretary may submit attributed worker receipts instead of the child when permitted. Otherwise keep the ordinary workflow. Assigned workers never start a team.',
].join('\n');

function checkTree(path) {
  const stat = lstatSync(path);
  if (stat.isDirectory()) {
    for (const entry of readdirSync(path)) checkTree(join(path, entry));
  } else if (!stat.isFile()) {
    throw new Error('Unsupported file or symlink: ' + path);
  }
}

// Compose only into a new, disposable output. Never modify a registered plugin here.
export function composeCodex(shared, specialized, output) {
  if (existsSync(output)) throw new Error('Skills destination already exists: ' + output);
  checkTree(shared);
  checkTree(specialized);
  const names = new Set();
  for (const tree of [shared, specialized]) {
    for (const dir of readdirSync(tree)) {
      const file = join(tree, dir, 'SKILL.md');
      const body = readFileSync(file, 'utf8');
      const id = /^---\r?\nname:\s*([\w-]+)\s*$/m.exec(body)?.[1];
      if (!id || id !== dir || names.has(id.toLowerCase())) throw new Error('Invalid or duplicate skill: ' + file);
      if (tree === specialized && id !== name) throw new Error('Unexpected Codex component: ' + id);
      names.add(id.toLowerCase());
    }
  }
  for (const file of ['SKILL.md', 'references/assurance.md', 'references/recovery.md']) {
    if (!readFileSync(join(specialized, name, file), 'utf8').trim()) throw new Error('Empty component file: ' + file);
  }
  const rel = 'campaign-orchestrator/SKILL.md';
  const base = readFileSync(join(shared, rel), 'utf8');
  if (base.includes('## Codex campaign mode')) throw new Error('Shared orchestrator already has a Codex route');
  cpSync(shared, output, { recursive: true, errorOnExist: true, force: false });
  cpSync(join(specialized, name), join(output, name), { recursive: true, errorOnExist: true, force: false });
  writeFileSync(join(output, rel), base.trimEnd() + '\n\n' + route + '\n');
}
