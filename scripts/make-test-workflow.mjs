// Copies the workflow for a local test run: the Claude call, the Gmail draft and the Google
// Sheets append are pointed at scripts/mock-server.mjs. Every other node is left exactly as it is.
import { readFileSync, writeFileSync } from 'node:fs';

const [src, dest, port = '5899'] = process.argv.slice(2);
const wf = JSON.parse(readFileSync(src, 'utf8'));
const base = `http://127.0.0.1:${port}`;
const post = (node, url, jsonBody) => ({
  id: node.id, name: node.name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: node.position,
  parameters: { method: 'POST', url, sendBody: true, specifyBody: 'json', jsonBody, options: {} },
  retryOnFail: node.retryOnFail, maxTries: node.maxTries, waitBetweenTries: 500, onError: node.onError,
});

wf.id = 'leadScoringTest01';
wf.name += ' (local test)';
wf.active = false;
wf.nodes = wf.nodes.map((node) => {
  if (node.name === 'AI extract (Claude)') {
    const p = { ...node.parameters, url: `${base}/v1/messages`, authentication: 'none' };
    delete p.nodeCredentialType;
    p.headerParameters = { parameters: [...p.headerParameters.parameters, { name: 'x-api-key', value: 'test-key' }] };
    return { ...node, parameters: p, waitBetweenTries: 500 };
  }
  if (node.type === 'n8n-nodes-base.gmail') {
    // Same values the Gmail node uses: To, Subject and Message.
    const p = node.parameters;
    const strip = (expr) => expr.replace(/^=\{\{\s*|\s*\}\}$/g, '');
    return post(node, `${base}/gmail/drafts`, `={{ JSON.stringify({ to: ${strip(p.options.sendTo)}, subject: ${strip(p.subject)}, body: ${strip(p.message)} }) }}`);
  }
  if (node.type === 'n8n-nodes-base.googleSheets') {
    return post(node, `${base}/sheets/${encodeURIComponent(node.parameters.sheetName.value)}`, '={{ JSON.stringify($json) }}');
  }
  return node;
});
writeFileSync(dest, JSON.stringify(wf, null, 2));
console.log(`wrote ${dest}`);
