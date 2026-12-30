// n8n Code node: "Sheet row" (Run Once for Each Item)
// Exactly the columns of the "Leads" tab, so the Google Sheets node can map them automatically.

// Google Sheets runs a cell that starts with = + - or @ as a formula, so a form field like
// "=IMPORTXML(...)" could fetch or leak sheet data. A leading ' makes Sheets keep it as text.
function sheetSafe(value) {
  return typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}
// Leads that never reached the AI arrive wrapped as { valid, lead }.
const l = $json.lead && $json.valid === false ? $json.lead : $json;
const draft = l.draft_status || (l.needs_draft ? 'Not created' : 'Not created: ' + (l.review_reason ? 'lead needs review' : 'no draft needed'));
return {
  json: {
    'Received at': l.received_at,
    'Lead ID': sheetSafe(l.lead_id),
    Status: l.status,
    Score: l.score === undefined ? '' : l.score,
    Why: sheetSafe(l.why || ''),
    Name: sheetSafe(l.name || ''),
    Email: sheetSafe(l.email || ''),
    Company: sheetSafe(l.company || ''),
    Need: sheetSafe(l.need || ''),
    Budget: sheetSafe(l.budget || ''),
    'Start within (days)': l.start_within_days === undefined ? '' : l.start_within_days,
    'Review reason': sheetSafe(l.review_reason || ''),
    'Gmail draft': sheetSafe(draft),
    'Form data': sheetSafe(l.raw || ''),
  },
};
