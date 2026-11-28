import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { createStore } from '../plugin/packages/campaign-core/src/core.mjs';
import { TOOL_DEFINITIONS } from '../plugin/packages/mcp-server/src/tools.mjs';

const root = join(import.meta.dirname, '..');
const run = args => spawnSync(process.execPath, [join(root,'scripts/setup.mjs'),...args], {encoding:'utf8'});
const json = path => readFile(path,'utf8').then(JSON.parse);
async function fixture(fn) {
  const scratchRoot = process.platform === 'win32'
    ? join(process.env.USERPROFILE || tmpdir(), '.campaign-manager-tests')
    : '/tmp';
  if (process.platform === 'win32') await mkdir(scratchRoot, { recursive: true });
  const dir = await mkdtemp(join(scratchRoot,'campaign-publication-'));
  try { await fn(dir); } finally { await rm(dir,{recursive:true,force:true}); }
}

test('explicit initialization creates an empty usable ledger and preserves existing campaigns on rerun', async () => fixture(async dir => {
  const state=join(dir,'state');
  let result=run(['init','--state-dir',state]);
  assert.equal(result.status,0,result.stderr);
  const store=createStore({stateDir:state});
  assert.equal(store.list().campaigns.length,0);
  await mkdir(join(dir,'scope'));
  store.create({campaign_id:'keep-me',objective:'Preserve the existing campaign',scope_roots:[join(dir,'scope')],actor:'owner'});
  store.dispose();
  result=run(['init','--state-dir',state]);assert.equal(result.status,0,result.stderr);
  const again=createStore({stateDir:state});
  assert.equal(again.detail('keep-me').version,1);again.dispose();
}));

test('Codex preparation creates a self-contained marketplace and server without editing host config', async () => fixture(async dir => {
  const state=join(dir,'state');assert.equal(run(['init','--state-dir',state]).status,0);
  const out=join(dir,'codex');const result=run(['codex','--state-dir',state,'--output',out]);
  assert.equal(result.status,0,result.stderr);
  const market=await json(join(out,'.agents/plugins/marketplace.json'));
  assert.equal(market.plugins[0].source.path,'./plugin');
  const mcp=(await json(join(out,'plugin/.mcp.json'))).mcpServers['research-campaign'];
  const probe=spawnSync(mcp.command,[...mcp.args],{cwd:mcp.cwd,env:{...process.env,...mcp.env},input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})+'\n',encoding:'utf8'});
  assert.equal(probe.status,0,probe.stderr);
  const tools=JSON.parse(probe.stdout).result.tools;
  assert.equal(tools.length,15);assert.ok(tools.some(t=>t.name==='campaign_context_hook'));
  assert.equal(mcp.env.CAMPAIGN_STATE_DIR,state);assert.equal(mcp.env.CAMPAIGN_HARNESS,'codex');assert.equal(mcp.env.CAMPAIGN_CONTEXT_HOOKS,'1');
  assert.equal(market.plugins[0].name,'agent-campaign-manager');
  const sentinel=join(out,'operator-note.txt');await writeFile(sentinel,'preserve');
  const duplicate=run(['codex','--state-dir',state,'--output',out]);
  assert.notEqual(duplicate.status,0,'Never silently overwrite an installation');
  assert.equal(await readFile(sentinel,'utf8'),'preserve');
}));

test('Claude Code preparation creates a plugin marketplace, per-process hook server and Claude hooks', async () => fixture(async dir => {
  const state=join(dir,'state');assert.equal(run(['init','--state-dir',state]).status,0);
  const out=join(dir,'claude');const result=run(['claude','--state-dir',state,'--output',out]);
  assert.equal(result.status,0,result.stderr);
  const market=await json(join(out,'.claude-plugin/marketplace.json'));
  assert.equal(market.plugins[0].name,'agent-campaign-manager');assert.equal(market.plugins[0].source,'./plugin');
  const manifest=await json(join(out,'plugin/.claude-plugin/plugin.json'));
  assert.equal(manifest.name,'agent-campaign-manager');
  const mcp=(await json(join(out,'plugin/.mcp.json'))).mcpServers['research-campaign'];
  assert.deepEqual(mcp.env,{CAMPAIGN_HARNESS:'claude',CAMPAIGN_CONTEXT_HOOKS:'1',CAMPAIGN_STATE_DIR:state});
  assert.equal(mcp.args[0],'${CLAUDE_PLUGIN_ROOT}/packages/mcp-server/src/server.mjs');
  const args=mcp.args.map(a=>a.replace('${CLAUDE_PLUGIN_ROOT}',join(out,'plugin')));
  const probe=spawnSync(mcp.command,args,{env:{...process.env,...mcp.env},input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})+'\n',encoding:'utf8'});
  assert.equal(probe.status,0,probe.stderr);
  assert.ok(JSON.parse(probe.stdout).result.tools.some(t=>t.name==='campaign_context_hook'));
  const hooks=(await json(join(out,'plugin/hooks/hooks.json'))).hooks;
  for (const event of ['SessionStart','PostToolUse','UserPromptSubmit']) {
    const handler=hooks[event][0].hooks[0];
    assert.equal(handler.type,'mcp_tool');assert.equal(handler.server,'plugin:agent-campaign-manager:research-campaign');
    assert.equal(handler.tool,'campaign_context_hook');assert.equal(handler.input.event,event);
  }
  assert.equal(hooks.SessionStart[0].matcher,'compact');
  assert.notEqual(run(['claude','--state-dir',state,'--output',out]).status,0,'Never silently overwrite an installation');
}));

test('Antigravity preparation creates a plugin with 64-char compliant tools, bridge server and PreInvocation hook', async () => fixture(async dir => {
  const state=join(dir,'state');assert.equal(run(['init','--state-dir',state]).status,0);
  const out=join(dir,'antigravity');const result=run(['antigravity','--state-dir',state,'--output',out]);
  assert.equal(result.status,0,result.stderr);
  const pluginDir=join(out,'agent-campaign-manager');
  const manifest=await json(join(pluginDir,'plugin.json'));
  assert.equal(manifest.name,'agent-campaign-manager');
  assert.equal(manifest.logo,'assets/logo.svg');
  const mcp=(await json(join(pluginDir,'mcp_config.json'))).mcpServers.campaign;
  assert.deepEqual(mcp.env,{CAMPAIGN_HARNESS:'antigravity',CAMPAIGN_CONTEXT_HOOKS:'1',CAMPAIGN_STATE_DIR:state});
  assert.equal(mcp.args[0],'${PLUGIN_ROOT}/packages/mcp-server/src/server.mjs');
  for (const tool of TOOL_DEFINITIONS) {
    assert.match(`mcp_${manifest.name}_campaign_${tool.name}`,/^[a-zA-Z0-9_-]{1,64}$/);
  }
  const args=mcp.args.map(a=>a.replace('${PLUGIN_ROOT}',pluginDir));
  const probe=spawnSync(mcp.command,args,{env:{...process.env,...mcp.env},input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})+'\n',encoding:'utf8'});
  assert.equal(probe.status,0,probe.stderr);
  const tools=JSON.parse(probe.stdout).result.tools;
  assert.equal(tools.length,14);
  assert.equal(tools.some(t=>t.name==='campaign_context_hook'),false);
  const hooks=await json(join(pluginDir,'hooks.json'));
  const pre=hooks['campaign-context-reminder']?.PreInvocation?.[0];
  assert.equal(pre?.type,'command');
  const hookProbe=spawnSync(pre.command,{cwd:pluginDir,shell:true,env:{...process.env,PLUGIN_DATA:join(dir,'plugin-data')},input:JSON.stringify({conversationId:'unbound-conv'}),encoding:'utf8'});
  assert.equal(hookProbe.status,0,hookProbe.stderr);
  assert.deepEqual(JSON.parse(hookProbe.stdout),{});
  assert.notEqual(run(['antigravity','--state-dir',state,'--output',out]).status,0,'Never silently overwrite an installation');
}));

test('Hermes preparation generates an untrusted hidden router and profile-specific MCP grant', async () => fixture(async dir => {
  const state=join(dir,'state');assert.equal(run(['init','--state-dir',state]).status,0);
  const profile=join(dir,'hermes-home');const out=join(dir,'hermes-install');
  const result=run(['hermes','--state-dir',state,'--hermes-home',profile,'--output',out]);
  assert.equal(result.status,0,result.stderr);
  const config=await json(join(out,'config.fragment.json'));
  assert.deepEqual(config.plugins.entries['campaign-manager'].mcp_allowlist,['campaign-router']);
  const server=config.mcp_servers['campaign-router'];
  assert.equal(server.trust,'untrusted');assert.deepEqual(server.tools.include,[]);
  assert.equal((await import('node:fs')).existsSync(join(profile,'plugin-data/campaign-manager/channels')),true);
  const probe=spawnSync(server.command,server.args,{cwd:server.cwd,env:{...process.env,...server.env},input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})+'\n',encoding:'utf8'});
  assert.equal(probe.status,0,probe.stderr);
  assert.equal(JSON.parse(probe.stdout).result.tools.length,14);
}));

test('Hermes router accepts the production ledger when it is reached through a symlinked path', { skip: process.platform === 'win32' && 'symlink creation needs extra privileges on Windows' }, async () => fixture(async dir => {
  // macOS temp and home paths often pass through /tmp, /var or a linked XDG directory.
  const state=join(dir,'state');assert.equal(run(['init','--state-dir',state]).status,0);
  const profile=join(dir,'hermes-home');const out=join(dir,'hermes-install');
  assert.equal(run(['hermes','--state-dir',state,'--hermes-home',profile,'--output',out]).status,0);
  const server=(await json(join(out,'config.fragment.json'))).mcp_servers['campaign-router'];
  const alias=join(dir,'state-alias');(await import('node:fs')).symlinkSync(state,alias,'dir');
  const args=server.args.map(value=>value===state?alias:value);
  assert.ok(args.includes(alias),'router arguments should name the state directory');
  const probe=spawnSync(server.command,args,{cwd:server.cwd,env:{...process.env,...server.env,CODEX_RESEARCH_CAMPAIGN_STATE_DIR:alias},input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})+'\n',encoding:'utf8'});
  assert.equal(probe.status,0,probe.stderr);
  assert.equal(JSON.parse(probe.stdout).result.tools.length,14);
}));

test('Windows security checks start PowerShell without the parent PSModulePath', async () => {
  // PowerShell 7 puts its own modules first; Windows PowerShell 5.1 then cannot load Get-Acl.
  const { windowsSecurityEnvironment } = await import('../hermes/security.mjs');
  const env = windowsSecurityEnvironment({ Path: 'C:\\Windows\\System32', PSModulePath: 'C:\\Program Files\\PowerShell\\7\\Modules', psmodulepath: 'duplicate', SystemRoot: 'C:\\Windows' });
  assert.deepEqual(Object.keys(env).filter(key => key.toLowerCase() === 'psmodulepath'), []);
  assert.equal(env.Path, 'C:\\Windows\\System32');
  assert.equal(env.SystemRoot, 'C:\\Windows');
});

test('Hermes native Windows preparation uses LOCALAPPDATA profile unless HERMES_HOME overrides it', async () => {
  const { resolveHermesHome } = await import('../scripts/paths.mjs');
  assert.equal(resolveHermesHome({ platform: 'win32', home: 'C:\\Users\\tester', env: {
    LOCALAPPDATA: 'C:\\Users\\tester\\AppData\\Local',
  } }), 'C:\\Users\\tester\\AppData\\Local\\hermes');
});

test('setup rejects missing explicit state and unknown options', async () => {
  assert.notEqual(run(['init']).status,0);
  assert.notEqual(run(['codex','--state-dir','relative-state','--unreviewed']).status,0);
});
