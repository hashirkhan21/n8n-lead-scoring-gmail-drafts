// n8n Code node: "Add draft result" (Run Once for Each Item)
// Runs after the Gmail step, on success and on failure, and records what happened.
const lead = $('Score lead').item.json;
const res = $json || {};
let draftStatus;
if (res.error) {
  const e = res.error;
  draftStatus = 'Failed: ' + String(typeof e === 'string' ? e : e.message || 'unknown error').slice(0, 200);
} else if (res.id) {
  draftStatus = `Created (draft ${res.id})`;
} else {
  draftStatus = 'Failed: Gmail returned no draft id';
}
return { json: { ...lead, draft_status: draftStatus } };
