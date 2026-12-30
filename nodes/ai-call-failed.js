// n8n Code node: "AI call failed" (Run Once for Each Item)
// Runs when the AI request still fails after its retries (timeout, 4xx, 5xx).
// The lead is kept and marked Needs review, so nothing is lost and the next lead carries on.
const lead = $('Prepare lead').item.json.lead;
const err = ($json && $json.error) || {};
const detail = typeof err === 'string' ? err : err.message || err.description || 'no details';
return {
  json: { ...lead, status: 'Needs review', review_reason: 'AI request failed: ' + String(detail).slice(0, 300), needs_draft: false },
};
