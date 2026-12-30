// n8n Code node: "Score lead" (Run Once for Each Item)
// Checks the AI reply, then scores the lead with plain rules (no AI judgment in the score)
// and writes the Gmail draft text. Change the settings below to match your business.

// ---------- Scoring rules ----------
// Points are added up; the total decides the label. Edit the numbers freely.
const BUDGET_POINTS = [ // checked top to bottom, first match wins
  { atLeast: 10000, points: 3 },
  { atLeast: 3000, points: 2 },
  { atLeast: 1000, points: 1 },
];
const BUDGET_CURRENCY = 'AUD'; // budgets in another currency are still scored, with a note
const SOON_DAYS = 30; // wants to start within this many days: +1
const SERVICE_MATCH_POINTS = 1; // what they need is one of your services: +1
const COMPANY_POINTS = 1; // they named a company: +1
const HOT_AT = 5; // total points for Hot
const WARM_AT = 3; // total points for Warm; below this is Cold
// A lead missing any of these is marked "Needs review" instead of being scored on a guess.
const REQUIRED_FOR_SCORE = ['need', 'budget'];
const SERVICES = ['website', 'online_store', 'seo', 'automation', 'branding'];
const SERVICE_NAMES = { website: 'a website', online_store: 'an online store', seo: 'SEO', automation: 'automation', branding: 'branding' };

// ---------- Draft reply ----------
const SENDER_NAME = 'YOUR_NAME';
const BOOKING_LINK = 'YOUR_BOOKING_LINK';
const DRAFT_FOR_NEEDS_REVIEW = true; // draft a reply that asks for the missing details
const SUBJECT = 'Thanks for getting in touch';
const NEXT_STEP = {
  Hot: `Could we set up a short call this week to talk it through? You can pick a time here: ${BOOKING_LINK}`,
  Warm: 'Could you tell me a little more about your timeline and what a good result looks like for you? Then I can suggest the best way to start.',
  Cold: "I'll send over some information about how we work and what projects usually involve, so you can see if it's a fit.",
};

const source = $('Prepare lead').item.json.lead;
const response = $json || {};
const lead = { ...source };

function review(reason) {
  return { json: { ...lead, status: 'Needs review', review_reason: reason, needs_draft: false } };
}

// ---------- 1. Is the AI reply usable? ----------
const stop = response.stop_reason;
if (stop !== 'end_turn') {
  if (stop === 'refusal') return review('AI declined to read this lead');
  if (stop === 'max_tokens') return review('AI reply was cut off (max_tokens)');
  if (stop === 'schema_enforcement_failed') return review('AI reply did not match the fixed fields');
  return review(`unexpected AI stop reason: ${stop === undefined ? 'none' : stop}`);
}
const texts = Array.isArray(response.content) ? response.content.filter((b) => b && b.type === 'text') : [];
if (texts.length === 0) return review('AI reply had no text');
let ai;
try { ai = JSON.parse(texts[texts.length - 1].text); } catch (e) { return review('AI reply was not valid JSON'); }
if (!ai || typeof ai !== 'object' || Array.isArray(ai)) return review('AI reply was not a JSON object');

const str = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const shape = [];
for (const k of ['name', 'company', 'need', 'budget_currency']) if (ai[k] !== null && typeof ai[k] !== 'string') shape.push(`${k} is not text`);
for (const k of ['budget_amount', 'start_within_days']) if (ai[k] !== null && num(ai[k]) === null) shape.push(`${k} is not a number`);
if (![...SERVICES, 'other'].includes(ai.service)) shape.push(`unknown service "${ai.service}"`);
if (!str(ai.reply_opening)) shape.push('reply_opening is empty');
if (shape.length) return review('AI reply: ' + shape.join('; '));

lead.name = str(ai.name) || '';
lead.company = str(ai.company) || '';
lead.need = str(ai.need) || '';
lead.service = ai.service;
const budget = num(ai.budget_amount);
const currency = (str(ai.budget_currency) || '').toUpperCase();
lead.budget = budget === null ? '' : `${currency || '?'} ${budget.toLocaleString('en-AU')}`;
const days = num(ai.start_within_days);
lead.start_within_days = days === null ? '' : Math.round(days);

// ---------- 2. Score with plain rules ----------
const missing = [];
if (REQUIRED_FOR_SCORE.includes('need') && !lead.need) missing.push('need');
if (REQUIRED_FOR_SCORE.includes('budget') && budget === null) missing.push('budget');
if (REQUIRED_FOR_SCORE.includes('company') && !lead.company) missing.push('company');

let score = 0;
const why = [];
if (budget !== null) {
  const band = BUDGET_POINTS.find((b) => budget >= b.atLeast);
  if (band) { score += band.points; why.push(`budget ${budget.toLocaleString('en-AU')} (+${band.points})`); }
  else why.push(`budget under ${BUDGET_POINTS[BUDGET_POINTS.length - 1].atLeast.toLocaleString('en-AU')} (+0)`);
  if (currency && currency !== BUDGET_CURRENCY) why.push(`budget is in ${currency}, compared as-is`);
}
if (days !== null && days <= SOON_DAYS) { score += 1; why.push(`starts within ${SOON_DAYS} days (+1)`); }
if (lead.service !== 'other') { score += SERVICE_MATCH_POINTS; why.push(`wants ${SERVICE_NAMES[lead.service] || lead.service} (+${SERVICE_MATCH_POINTS})`); }
if (lead.company) { score += COMPANY_POINTS; why.push(`company given (+${COMPANY_POINTS})`); }

lead.why = why.join(', ');
if (missing.length) {
  lead.score = ''; // not scored on partial information
  lead.status = 'Needs review';
  lead.review_reason = `missing ${missing.join(' and ')}, so not scored`;
} else {
  lead.score = score;
  lead.status = score >= HOT_AT ? 'Hot' : score >= WARM_AT ? 'Warm' : 'Cold';
  lead.review_reason = '';
}

// ---------- 3. Draft reply (a person checks and sends it) ----------
const firstName = lead.name ? lead.name.split(/\s+/)[0] : '';
const ask = {
  need: 'a bit more about what you need',
  budget: 'the budget you have in mind',
  company: 'the name of your business',
};
let nextStep;
if (lead.status === 'Needs review') {
  const parts = missing.map((m) => ask[m]);
  nextStep = `So I can give you a useful answer, could you share ${parts.join(' and ')}?`;
} else {
  nextStep = NEXT_STEP[lead.status];
}
lead.needs_draft = lead.status !== 'Needs review' || DRAFT_FOR_NEEDS_REVIEW;
lead.draft = lead.needs_draft
  ? {
      to: lead.email,
      subject: SUBJECT,
      body: [`Hi ${firstName || 'there'},`, '', str(ai.reply_opening), '', nextStep, '', 'Kind regards,', SENDER_NAME].join('\n'),
    }
  : null;
return { json: lead };
