// Posts each lead to the n8n webhook, then reads what the mock Gmail and Sheets received
// and checks every lead got the right status, row and draft.
import { readFileSync } from 'node:fs';

const [webhook, mock, ...files] = process.argv.slice(2);
const groups = files.map((f) => ({ file: f, cases: JSON.parse(readFileSync(f, 'utf8')) }));
const all = groups.flatMap((g) => g.cases);
let failures = 0;

for (const c of all) {
  const res = await fetch(webhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c.body) });
  c.response = { status: res.status, body: await res.json() };
}
// Sheet rows are written after the webhook answers, so give the runs a moment.
let rec;
for (let i = 0; i < 40; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  rec = await (await fetch(`${mock}/recorded`)).json();
  if ((rec.sheets.Leads ?? []).length >= all.length + 1) break;
}
const rows = rec.sheets.Leads ?? [];

for (const g of groups) {
  console.log(`\n### ${g.file.split('/').pop()}\n`);
  console.log('| Result | Lead | Status | Score | Why / review reason | Gmail draft |');
  console.log('|---|---|---|---|---|---|');
  for (const c of g.cases) {
    const id = c.response.body.lead_id;
    const found = rows.filter((r) => r['Lead ID'] === id);
    const row = found[0];
    const draftOk = !row ? false
      : c.expect.draft === true ? row['Gmail draft'].startsWith('Created')
      : c.expect.draft === 'failed' ? row['Gmail draft'].startsWith('Failed')
      : row['Gmail draft'].startsWith('Not created');
    const ok = found.length === 1 && row.Status === c.expect.status && draftOk;
    if (!ok) failures++;
    const why = row ? (row['Review reason'] || row.Why) : 'no row written';
    console.log(`| ${ok ? 'PASS' : 'FAIL'} | ${c.label} | ${row?.Status ?? '-'} | ${row?.Score ?? ''} | ${why} | ${row?.['Gmail draft'] ?? ''} |`);
  }
}

const sample = JSON.parse(readFileSync(files[0], 'utf8'));
console.log('\n### Gmail drafts created for the 5 sample leads\n');
for (const c of sample) {
  const d = rec.drafts.find((x) => x.to === c.body.email || x.to === c.body.Email || x.to === c.body['Email Address']);
  if (!d) { console.log(`(no draft for ${c.label})\n`); continue; }
  console.log(`**To:** ${d.to}  \n**Subject:** ${d.subject}\n\n\`\`\`\n${d.body}\n\`\`\`\n`);
}

const downTries = rec.ai_requests.filter((r) => r.content.includes('MOCK_AI_DOWN')).length;
const noEmailToAi = rec.ai_requests.some((r) => /No Email|Bad Email/.test(r.content));
const emailsToAi = rec.ai_requests.some((r) => /@/.test(r.content));
const first = rec.ai_requests[0] ?? {};
console.log('### Checks\n');
console.log(`- AI calls made: ${rec.ai_requests.length} (the outage case was tried ${downTries} times)`);
console.log(`- Leads without a usable email sent to the AI: ${noEmailToAi ? 'yes' : 'no'}`);
console.log(`- Email addresses sent to the AI: ${emailsToAi ? 'yes' : 'no'}`);
console.log(`- AI request: model=${first.model}, format=${first.output_config?.format?.type}, effort=${first.output_config?.effort}, fallbacks=${first.fallbacks}, beta header=${first.headers?.['anthropic-beta']}`);
console.log(`- Gmail drafts created: ${rec.drafts.length}, Gmail failures: ${rec.gmail_failures} (3 tries for the failing case)`);
console.log(`- Sheet rows written: ${rows.length} (includes the start-up probe)`);
const formulaRow = rows.find((r) => String(r.Name).includes('IMPORTXML'));
console.log(`- Formula in a form field stored as text: ${formulaRow && formulaRow.Name.startsWith("'") ? 'yes' : 'no'}`);
if (downTries !== 3) { failures++; console.log('FAIL: expected 3 tries for the outage case'); }
if (rec.gmail_failures !== 3) { failures++; console.log('FAIL: expected 3 Gmail tries for the failing case'); }
if (noEmailToAi || emailsToAi) failures++;
if (!formulaRow || !formulaRow.Name.startsWith("'")) failures++;
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
