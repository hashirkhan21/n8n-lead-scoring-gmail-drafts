import test from 'node:test';
import assert from 'node:assert/strict';
import { runAll, runEach, sample } from './harness.mjs';

const prepare = (body) => runAll('prepare-lead.js', [{ body }])[0].json;
const aiMessage = (reply, stop = 'end_turn') => ({ stop_reason: stop, content: [{ type: 'text', text: JSON.stringify(reply) }] });
const okLead = () => prepare({ name: 'Priya', email: 'Priya@Example.com', company: 'Harbour', message: 'New website please' });
const score = (reply, stop) => runEach('score-lead.js', aiMessage(reply, stop), { 'Prepare lead': okLead() });
const replies = sample('mock-ai-replies.json').replies;
const base = { name: 'Priya Nair', company: 'Harbour Physio', need: 'A website.', service: 'website', budget_amount: 12000, budget_currency: 'AUD', start_within_days: 30, reply_opening: 'Thanks for reaching out.' };

test('prepare: field names match in any case and the email never goes to the AI', () => {
  const out = prepare({ 'Full Name': 'Ana', 'Email Address': 'Ana@Silva.Example ', 'Project details': 'Automate onboarding' });
  assert.equal(out.valid, true);
  assert.equal(out.lead.email, 'ana@silva.example');
  const content = out.ai_request.messages[0].content;
  assert.ok(content.includes('Automate onboarding'));
  assert.ok(!content.includes('@'));
});

test('prepare: no email, bad email, empty form and non-object bodies are not sent to the AI', () => {
  for (const body of [{ name: 'x', message: 'hello there' }, { email: 'sam@gmail', message: 'hi' }, { email: 'a@b.com' }, 'text', [1, 2], null]) {
    const out = prepare(body);
    assert.equal(out.valid, false, JSON.stringify(body));
    assert.equal(out.ai_request, null);
    assert.equal(out.lead.status, 'Needs review');
    assert.ok(out.lead.review_reason.length > 0);
  }
});

test('prepare: AI request uses structured outputs, low effort, fallbacks and nullable fields', () => {
  const req = okLead().ai_request;
  assert.equal(req.model, 'claude-opus-5-6');
  assert.equal(req.output_config.effort, 'low');
  assert.equal(req.output_config.format.type, 'json_schema');
  assert.equal(req.fallbacks, 'default');
  const props = req.output_config.format.schema.properties;
  assert.deepEqual(props.budget_amount.type, ['number', 'null']);
  assert.deepEqual(Object.keys(props).sort(), [...req.output_config.format.schema.required].sort());
  assert.ok(!JSON.stringify(req).includes('nullable'), 'nullable is not JSON Schema and is rejected');
});

test('score: the sample replies give Hot, Warm, Cold and Needs review by the rules', () => {
  const get = (m) => replies.find((r) => r.match === m).reply;
  assert.equal(score(get('Harbour Physio')).json.status, 'Hot');
  assert.equal(score(get('Becker Plumbing')).json.status, 'Warm');
  assert.equal(score(get('Jess Lim')).json.status, 'Cold');
  const review = score(get('Coastline Cafe')).json;
  assert.equal(review.status, 'Needs review');
  assert.equal(review.score, '');
  assert.match(review.review_reason, /missing budget/);
  assert.match(review.draft.body, /budget you have in mind/);
});

test('score: missing need or budget is never guessed', () => {
  const both = score({ ...base, need: null, budget_amount: null }).json;
  assert.equal(both.status, 'Needs review');
  assert.match(both.review_reason, /missing need and budget/);
});

test('score: thresholds are exact', () => {
  // 3000 (+2) + website (+1) + company (+1) + soon (+1) = 5 = Hot
  assert.equal(score({ ...base, budget_amount: 3000 }).json.score, 5);
  assert.equal(score({ ...base, budget_amount: 3000 }).json.status, 'Hot');
  // 2999 drops to +1 -> 4 = Warm
  assert.equal(score({ ...base, budget_amount: 2999 }).json.status, 'Warm');
  // nothing but a tiny budget -> 0 = Cold
  const cold = score({ ...base, company: null, service: 'other', start_within_days: 90, budget_amount: 10 }).json;
  assert.equal(cold.score, 0);
  assert.equal(cold.status, 'Cold');
});

test('score: a budget in another currency is scored with a note', () => {
  const out = score({ ...base, budget_currency: 'usd' }).json;
  assert.match(out.why, /budget is in USD/);
  assert.equal(out.budget, 'USD 12,000');
});

test('score: unusable AI replies become Needs review without a draft', () => {
  const cases = [
    [{ stop_reason: 'refusal', content: [] }, /declined/],
    [{ stop_reason: 'max_tokens', content: [] }, /cut off/],
    [{ stop_reason: 'schema_enforcement_failed', content: [] }, /did not match/],
    [{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sure!' }] }, /not valid JSON/],
    [{ stop_reason: 'end_turn', content: [] }, /no text/],
    [aiMessage({ ...base, service: 'plumbing' }), /unknown service/],
    [aiMessage({ ...base, budget_amount: '12k' }), /budget_amount is not a number/],
    [aiMessage({ ...base, reply_opening: '' }), /reply_opening is empty/],
  ];
  for (const [response, reason] of cases) {
    const out = runEach('score-lead.js', response, { 'Prepare lead': okLead() }).json;
    assert.equal(out.status, 'Needs review');
    assert.equal(out.needs_draft, false);
    assert.match(out.review_reason, reason);
  }
});

test('score: the draft goes to the lead, greets by first name and is plain text', () => {
  const out = score({ ...base, name: 'Priya Nair' }).json;
  assert.equal(out.draft.to, 'priya@example.com');
  assert.match(out.draft.body, /^Hi Priya,/);
  assert.match(out.draft.body, /YOUR_BOOKING_LINK/);
  assert.ok(!/<[a-z]/i.test(out.draft.body));
  const noName = score({ ...base, name: null }).json;
  assert.match(noName.draft.body, /^Hi there,/);
});

test('AI call failed keeps the lead as Needs review', () => {
  const out = runEach('ai-call-failed.js', { error: { message: 'timeout of 120000ms exceeded' } }, { 'Prepare lead': okLead() }).json;
  assert.equal(out.status, 'Needs review');
  assert.equal(out.needs_draft, false);
  assert.match(out.review_reason, /timeout/);
  assert.equal(out.email, 'priya@example.com');
});

test('draft result records success and failure', () => {
  const lead = score(base).json;
  assert.match(runEach('add-draft-result.js', { id: 'r-1' }, { 'Score lead': lead }).json.draft_status, /^Created \(draft r-1\)/);
  assert.match(runEach('add-draft-result.js', { error: { message: 'quota' } }, { 'Score lead': lead }).json.draft_status, /^Failed: quota/);
  assert.match(runEach('add-draft-result.js', {}, { 'Score lead': lead }).json.draft_status, /^Failed/);
});

test('sheet row: same columns for every path, formulas stored as text', () => {
  const columns = ['Received at', 'Lead ID', 'Status', 'Score', 'Why', 'Name', 'Email', 'Company', 'Need', 'Budget', 'Start within (days)', 'Review reason', 'Gmail draft', 'Form data'];
  const scored = runEach('sheet-row.js', { ...score({ ...base, name: '=HYPERLINK("x")' }).json, draft_status: 'Created (draft r-1)' }).json;
  const invalid = runEach('sheet-row.js', prepare({ name: 'x', message: '+61 400 000 000' })).json;
  const failed = runEach('sheet-row.js', runEach('ai-call-failed.js', { error: 'boom' }, { 'Prepare lead': okLead() }).json).json;
  for (const row of [scored, invalid, failed]) assert.deepEqual(Object.keys(row), columns);
  assert.equal(scored.Name, "'=HYPERLINK(\"x\")");
  assert.equal(invalid.Status, 'Needs review');
  assert.match(invalid['Gmail draft'], /^Not created/);
  assert.match(failed['Review reason'], /AI request failed/);
});
