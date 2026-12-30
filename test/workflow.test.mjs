import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { nodeCode } from './harness.mjs';

const path = new URL('../workflow/lead-scoring-gmail-drafts.json', import.meta.url);
const wf = JSON.parse(readFileSync(path, 'utf8'));
const byName = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));

test('workflow file is up to date with nodes/*.js', () => {
  const before = readFileSync(path, 'utf8');
  execFileSync(process.execPath, [new URL('../scripts/build-workflow.mjs', import.meta.url).pathname]);
  assert.equal(readFileSync(path, 'utf8'), before, 'run: node scripts/build-workflow.mjs');
});

test('every Code node runs the script from nodes/', () => {
  const files = { 'Prepare lead': 'prepare-lead.js', 'Score lead': 'score-lead.js', 'AI call failed': 'ai-call-failed.js', 'Add draft result': 'add-draft-result.js', 'Sheet row': 'sheet-row.js' };
  for (const [name, file] of Object.entries(files)) assert.equal(byName[name].parameters.jsCode, nodeCode(file), name);
});

test('every node is reachable from the form webhook and every path ends in the sheet', () => {
  const seen = new Set(['Website form']);
  const queue = ['Website form'];
  while (queue.length) {
    const from = queue.shift();
    for (const out of wf.connections[from]?.main ?? []) for (const c of out) {
      assert.ok(byName[c.node], `missing node ${c.node}`);
      if (!seen.has(c.node)) { seen.add(c.node); queue.push(c.node); }
    }
  }
  const expected = wf.nodes.filter((n) => n.type !== 'n8n-nodes-base.stickyNote').map((n) => n.name);
  assert.deepEqual([...seen].sort(), expected.sort());
  const into = (t) => Object.entries(wf.connections).filter(([, v]) => v.main.some((o) => o.some((c) => c.node === t))).map(([k]) => k).sort();
  assert.deepEqual(into('Sheet row'), ['Add draft result', 'Draft a reply?', 'Usable lead?']);
  assert.equal(wf.connections['AI extract (Claude)'].main[1][0].node, 'AI call failed');
  assert.equal(wf.connections['Create Gmail draft'].main[1][0].node, 'Add draft result');
  for (const n of ['AI extract (Claude)', 'Create Gmail draft']) assert.equal(byName[n].onError, 'continueErrorOutput');
});

test('Gmail only creates drafts, never sends', () => {
  const gmail = wf.nodes.filter((n) => n.type === 'n8n-nodes-base.gmail');
  assert.equal(gmail.length, 1);
  assert.equal(gmail[0].parameters.resource, 'draft');
  assert.equal(gmail[0].parameters.operation, 'create');
  assert.equal(gmail[0].parameters.emailType, 'text');
  assert.equal(gmail[0].parameters.options.sendTo, '={{ $json.draft.to }}');
});

test('no secrets or real ids in the workflow', () => {
  const text = JSON.stringify(wf);
  assert.ok(!/sk-ant-|AIza|ya29\./.test(text));
  for (const n of wf.nodes) assert.ok(!('credentials' in n), n.name);
  assert.equal(byName['Append to Leads sheet'].parameters.documentId.value, 'PASTE_YOUR_GOOGLE_SHEET_URL_HERE');
});
