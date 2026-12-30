// Local stand-in for the Claude API, Gmail drafts and Google Sheets, used only by scripts/run-in-n8n.sh.
// AI replies come from samples/mock-ai-replies.json. Words in the lead pick failure cases:
//   MOCK_AI_DOWN -> HTTP 500 every time, MOCK_NOT_JSON -> prose instead of JSON,
//   MOCK_REFUSAL -> stop_reason "refusal", MOCK_GMAIL_FAIL (in the draft) -> Gmail answers 500.
import http from 'node:http';
import { readFileSync } from 'node:fs';

const port = Number(process.env.MOCK_PORT || 5899);
const { replies } = JSON.parse(readFileSync(new URL('../samples/mock-ai-replies.json', import.meta.url), 'utf8'));
const recorded = { ai_requests: [], drafts: [], gmail_failures: 0, sheets: {} };

const reply = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const message = (text, stop = 'end_turn') => ({
  id: 'msg_mock', type: 'message', role: 'assistant', model: 'mock',
  stop_reason: stop, content: text === null ? [] : [{ type: 'thinking', thinking: '' }, { type: 'text', text }],
});

http.createServer((req, res) => {
  let data = '';
  req.on('data', (c) => (data += c));
  req.on('end', () => {
    if (req.method === 'GET' && req.url === '/recorded') return reply(res, 200, recorded);
    let body = {};
    try { body = JSON.parse(data || '{}'); } catch { return reply(res, 400, { error: 'bad json' }); }

    if (req.method === 'POST' && req.url === '/v1/messages') {
      const content = body.messages?.[0]?.content ?? '';
      recorded.ai_requests.push({ headers: { 'x-api-key': req.headers['x-api-key'], 'anthropic-beta': req.headers['anthropic-beta'] }, model: body.model, output_config: body.output_config, fallbacks: body.fallbacks, content });
      if (content.includes('MOCK_AI_DOWN')) return reply(res, 500, { type: 'error', error: { type: 'api_error', message: 'mock outage' } });
      if (content.includes('MOCK_NOT_JSON')) return reply(res, 200, message('Sure! This looks like a great lead.'));
      if (content.includes('MOCK_REFUSAL')) return reply(res, 200, message(null, 'refusal'));
      const hit = replies.find((r) => content.includes(r.match));
      if (!hit) return reply(res, 200, message('no mock reply for this lead'));
      return reply(res, 200, message(JSON.stringify(hit.reply)));
    }
    if (req.method === 'POST' && req.url === '/gmail/drafts') {
      if (String(body.body).includes('MOCK_GMAIL_FAIL')) {
        recorded.gmail_failures++;
        return reply(res, 500, { error: { code: 500, message: 'mock Gmail outage' } });
      }
      const id = `r-mock-${recorded.drafts.length + 1}`;
      recorded.drafts.push({ id, ...body });
      return reply(res, 200, { id, message: { id: `m-${id}`, threadId: `t-${id}`, labelIds: ['DRAFT'] } });
    }
    const m = req.url.match(/^\/sheets\/(.+)$/);
    if (req.method === 'POST' && m) {
      (recorded.sheets[decodeURIComponent(m[1])] ??= []).push(body);
      return reply(res, 200, { ok: true });
    }
    reply(res, 404, { error: 'not found' });
  });
}).listen(port, '127.0.0.1', () => console.log(`mock listening on ${port}`));
