// Builds workflow/lead-scoring-gmail-drafts.json from the Code node scripts in nodes/.
// Run: node scripts/build-workflow.mjs   (the tests check the committed file is up to date)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const code = (name) => readFileSync(join(root, 'nodes', name), 'utf8');
export const WORKFLOW_FILE = 'lead-scoring-gmail-drafts.json';
const SHEET_URL = 'PASTE_YOUR_GOOGLE_SHEET_URL_HERE';

const codeNode = (id, name, file, position, eachItem) => ({
  id,
  name,
  type: 'n8n-nodes-base.code',
  typeVersion: 2,
  position,
  parameters: eachItem ? { mode: 'runOnceForEachItem', jsCode: code(file) } : { jsCode: code(file) },
});

const ifNode = (id, name, field, position) => ({
  id,
  name,
  type: 'n8n-nodes-base.if',
  typeVersion: 2.2,
  position,
  parameters: {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
      conditions: [
        {
          id: `${id}-cond`,
          leftValue: `={{ $json.${field} }}`,
          rightValue: true,
          operator: { type: 'boolean', operation: 'true', singleValue: true },
        },
      ],
      combinator: 'and',
    },
    options: {},
  },
});

const nodes = [
  {
    id: 'webhook',
    name: 'Website form',
    type: 'n8n-nodes-base.webhook',
    typeVersion: 2,
    position: [0, 300],
    webhookId: '3c7a1e52-9d4b-4f1e-8a60-5b2c7d9e0f13',
    parameters: { httpMethod: 'POST', path: 'lead-intake', responseMode: 'responseNode', options: {} },
  },
  codeNode('prepare', 'Prepare lead', 'prepare-lead.js', [220, 300], false),
  {
    id: 'respond',
    name: 'Reply to form',
    type: 'n8n-nodes-base.respondToWebhook',
    typeVersion: 1.1,
    position: [440, 80],
    parameters: {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify({ received: true, lead_id: $json.lead.lead_id, accepted: $json.valid }) }}',
      options: { responseCode: 200 },
    },
  },
  ifNode('if-valid', 'Usable lead?', 'valid', [440, 300]),
  {
    id: 'ai',
    name: 'AI extract (Claude)',
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [660, 200],
    parameters: {
      method: 'POST',
      url: 'https://api.anthropic.com/v1/messages',
      authentication: 'predefinedCredentialType',
      nodeCredentialType: 'anthropicApi',
      sendHeaders: true,
      headerParameters: { parameters: [{ name: 'anthropic-beta', value: 'server-side-fallback-2026-07-01' }] },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json.ai_request) }}',
      options: { timeout: 120000 },
    },
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 3000,
    onError: 'continueErrorOutput',
  },
  codeNode('score', 'Score lead', 'score-lead.js', [880, 120], true),
  codeNode('ai-failed', 'AI call failed', 'ai-call-failed.js', [880, 340], true),
  ifNode('if-draft', 'Draft a reply?', 'needs_draft', [1100, 220]),
  {
    id: 'gmail',
    name: 'Create Gmail draft',
    type: 'n8n-nodes-base.gmail',
    typeVersion: 2.1,
    position: [1320, 120],
    parameters: {
      resource: 'draft',
      operation: 'create',
      subject: '={{ $json.draft.subject }}',
      emailType: 'text',
      message: '={{ $json.draft.body }}',
      options: { sendTo: '={{ $json.draft.to }}' },
    },
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 3000,
    onError: 'continueErrorOutput',
  },
  codeNode('draft-result', 'Add draft result', 'add-draft-result.js', [1540, 120], true),
  codeNode('sheet-row', 'Sheet row', 'sheet-row.js', [1760, 300], true),
  {
    id: 'sheet',
    name: 'Append to Leads sheet',
    type: 'n8n-nodes-base.googleSheets',
    typeVersion: 4.5,
    position: [1980, 300],
    parameters: {
      operation: 'append',
      documentId: { __rl: true, mode: 'url', value: SHEET_URL },
      sheetName: { __rl: true, mode: 'name', value: 'Leads' },
      columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: [], schema: [] },
      options: {},
    },
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 3000,
  },
  {
    id: 'note',
    name: 'How this works',
    type: 'n8n-nodes-base.stickyNote',
    typeVersion: 1,
    position: [-20, 520],
    parameters: {
      width: 700,
      height: 280,
      content:
        '## Website lead → score → Sheet → Gmail draft\n' +
        '1. **Prepare lead** needs an email and some details. Leads without them go straight to the sheet as *Needs review*.\n' +
        '2. **AI extract** pulls out name, company, need, budget and start date. It never decides the score.\n' +
        '3. **Score lead** adds up points with plain rules you can edit at the top of the node: Hot, Warm or Cold. Missing need or budget = *Needs review*, not a guess.\n' +
        '4. **Create Gmail draft** saves a reply in Drafts. Nothing is ever sent; a person checks and sends it.\n' +
        '5. Every lead, including failures, gets one row in the **Leads** tab.\n\n' +
        'Setup: Anthropic, Gmail and Google Sheets credentials, and your Sheet URL in the last node.',
    },
  },
];

const main = (...targets) => targets.map((list) => list.map((node) => ({ node, type: 'main', index: 0 })));
const connections = {
  'Website form': { main: main(['Prepare lead']) },
  'Prepare lead': { main: main(['Reply to form', 'Usable lead?']) },
  'Usable lead?': { main: main(['AI extract (Claude)'], ['Sheet row']) },
  'AI extract (Claude)': { main: main(['Score lead'], ['AI call failed']) },
  'Score lead': { main: main(['Draft a reply?']) },
  'AI call failed': { main: main(['Draft a reply?']) },
  'Draft a reply?': { main: main(['Create Gmail draft'], ['Sheet row']) },
  'Create Gmail draft': { main: main(['Add draft result'], ['Add draft result']) },
  'Add draft result': { main: main(['Sheet row']) },
  'Sheet row': { main: main(['Append to Leads sheet']) },
};

const workflow = {
  name: 'Lead scoring: website form to Sheet and Gmail drafts',
  nodes,
  connections,
  settings: { executionOrder: 'v1' },
  pinData: {},
  meta: { templateCredsSetupCompleted: false },
};

writeFileSync(join(root, 'workflow', WORKFLOW_FILE), JSON.stringify(workflow, null, 2) + '\n');
console.log(`wrote workflow/${WORKFLOW_FILE}`);
