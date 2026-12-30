# Setup and how to use it

These notes assume you have an n8n account (Cloud or self-hosted) and a Google account with Gmail.

## 1. Import the workflow

1. In n8n, open **Workflows → Create → Import from file** (or the **⋯** menu → *Import from file*).
2. Pick `workflow/lead-scoring-gmail-drafts.json`.
3. You'll see the nodes from left to right, with a yellow note explaining the flow.

## 2. Create the Google Sheet

1. Make a new Google Sheet and rename the first tab to `Leads`.
2. Paste these headers into row 1, one per column:

   `Received at | Lead ID | Status | Score | Why | Name | Email | Company | Need | Budget | Start within (days) | Review reason | Gmail draft | Form data`

3. Copy the Sheet's URL.

## 3. Add the three credentials

| Node | What to do |
|---|---|
| **AI extract (Claude)** | Open it, choose *Credential → Create new → Anthropic*, paste your Anthropic API key. |
| **Create Gmail draft** | Choose *Create new → Gmail OAuth2* and sign in with the Gmail account the drafts should appear in. |
| **Append to Leads sheet** | Choose *Create new → Google Sheets OAuth2*, sign in, then paste the Sheet URL into *Document*. |

The API key and Google sign-ins stay inside your n8n account; the workflow file holds none of them.

## 4. Make it yours (two places to edit)

**Score lead** (top of the node):

- `BUDGET_POINTS`, `SOON_DAYS`, `HOT_AT`, `WARM_AT`: your Hot / Warm / Cold rules.
- `SERVICES`: what you offer. Keep it the same as `SERVICES` in **Prepare lead**.
- `REQUIRED_FOR_SCORE`: what must be present before a lead is scored (default: need and budget).
- `SENDER_NAME`, `BOOKING_LINK`, `SUBJECT` and `NEXT_STEP`: the reply text for each label.
- `DRAFT_FOR_NEEDS_REVIEW`: `true` drafts a reply asking for the missing detail; `false` drafts nothing for those leads.

**Prepare lead** (top of the node):

- `EMAIL_FIELDS` / `TEXT_FIELDS`: your form's field names, if they're unusual.
- `MODEL`, `EFFORT` and the `INSTRUCTIONS` the AI follows.

The opening sentence of each draft is written by the AI from the lead's message; the rest is your template. The AI is told not to mention prices, dates or promises.

## 5. Connect your form

1. Open **Website form** and copy the **Production URL** (ends in `/webhook/lead-intake`).
2. Turn the workflow on (**Publish** / **Active**).
3. In your form tool, add a webhook that sends each submission as JSON to that URL. Most tools have this built in (Webflow, Elementor Pro, Gravity Forms, Jotform, Typeform, Tally, Formspree); WordPress plugins without it can use Zapier or a small plugin.
4. Send a test:

```bash
curl -X POST https://YOUR-N8N/webhook/lead-intake \
  -H 'content-type: application/json' \
  -d '{"name":"Test Lead","email":"you@yourdomain.com","company":"Test Co","message":"We need a new website, budget around $5k, starting next month."}'
```

You should get `{"received":true,...,"accepted":true}`, a new row in the sheet and a draft in Gmail.

## Day to day

- New leads appear as rows. Filter the **Status** column to see Hot leads first.
- Open Gmail **Drafts**, read each reply, edit if needed and press Send. Nothing is sent without you.
- **Needs review** rows say why in **Review reason**: missing budget or need (a draft asking for it is waiting), no valid email, or an AI or Gmail error. **Form data** keeps what the lead typed, so nothing is lost.
- To change the rules, edit the settings in **Score lead** and save. New leads use the new rules; old rows stay as they were.
- Failed runs are also listed under **Executions** in n8n.

## Costs

Each lead is one short AI request at low effort. Leads without a usable email never reach the AI.
