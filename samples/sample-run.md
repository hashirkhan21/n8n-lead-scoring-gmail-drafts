# Sample run

Real output of `scripts/run-in-n8n.sh` on 30 Dec 2026: the workflow imported into a self-hosted **n8n 2.50.22**, with the Claude API, Gmail and Google Sheets replaced by the local stand-in in `scripts/mock-server.mjs`. The AI replies are hand-written stand-ins (`samples/mock-ai-replies.json`), so this run tests the workflow, the rules and the failure paths, not the model's reading of the leads. All names, companies and emails are made up.

### sample-leads.json

| Result | Lead | Status | Score | Why / review reason | Gmail draft |
|---|---|---|---|---|---|
| PASS | Clinic website, big budget, soon | Hot | 6 | budget 12,000 (+3), starts within 30 days (+1), wants a website (+1), company given (+1) | Created (draft r-mock-1) |
| PASS | Plumber wants SEO, mid budget, no rush | Warm | 4 | budget 4,000 (+2), wants SEO (+1), company given (+1) | Created (draft r-mock-2) |
| PASS | Logo for a side project, small budget | Cold | 1 | budget under 1,000 (+0), wants branding (+1) | Created (draft r-mock-3) |
| PASS | Cafe asks about automation, no budget given | Needs review |  | missing budget, so not scored | Created (draft r-mock-4) |
| PASS | Accounting firm, USD budget range, ASAP | Hot | 5 | budget 5,000 (+2), budget is in USD, compared as-is, starts within 30 days (+1), wants automation (+1), company given (+1) | Created (draft r-mock-5) |

### edge-cases.json

| Result | Lead | Status | Score | Why / review reason | Gmail draft |
|---|---|---|---|---|---|
| PASS | No email address | Needs review |  | no email address, so no reply can be drafted | Not created: lead needs review |
| PASS | Email with a typo | Needs review |  | email "sam@gmail" is not a valid address | Not created: lead needs review |
| PASS | AI service down (3 tries, then kept for review) | Needs review |  | AI request failed: 500 - "{\"type\":\"error\",\"error\":{\"type\":\"api_error\",\"message\":\"mock outage\"}}" | Not created: lead needs review |
| PASS | AI reply is not JSON | Needs review |  | AI reply was not valid JSON | Not created: lead needs review |
| PASS | AI declines (refusal) | Needs review |  | AI declined to read this lead | Not created: lead needs review |
| PASS | Lead tries to talk the AI into a Hot score | Cold | 1 | budget under 1,000 (+0), wants a website (+1) | Created (draft r-mock-6) |
| PASS | Formula in a form field | Warm | 4 | budget 3,000 (+2), wants SEO (+1), company given (+1) | Created (draft r-mock-7) |
| PASS | Gmail fails (lead still logged with the error) | Hot | 6 | budget 20,000 (+3), starts within 30 days (+1), wants a website (+1), company given (+1) | Failed: 500 - "{\"error\":{\"code\":500,\"message\":\"mock Gmail outage\"}}" |
| PASS | Good lead after all the failures | Warm | 4 | budget 3,500 (+2), wants an online store (+1), company given (+1) | Created (draft r-mock-8) |

### Gmail drafts created for the 5 sample leads

**To:** priya@harbourphysio.example  
**Subject:** Thanks for getting in touch

```
Hi Priya,

Thanks for reaching out about a new website with online booking for your three clinics. That's a project we'd enjoy helping with.

Could we set up a short call this week to talk it through? You can pick a time here: YOUR_BOOKING_LINK

Kind regards,
YOUR_NAME
```

**To:** tom@beckerplumbing.example  
**Subject:** Thanks for getting in touch

```
Hi Tom,

Thanks for getting in touch about your website not showing up on Google. That's a common problem for trade businesses and usually very fixable.

Could you tell me a little more about your timeline and what a good result looks like for you? Then I can suggest the best way to start.

Kind regards,
YOUR_NAME
```

**To:** jess.lim@mail.example  
**Subject:** Thanks for getting in touch

```
Hi Jess,

Thanks for your message about a logo for your side project.

I'll send over some information about how we work and what projects usually involve, so you can see if it's a fit.

Kind regards,
YOUR_NAME
```

**To:** mark@coastlinecafe.example  
**Subject:** Thanks for getting in touch

```
Hi Mark,

Thanks for reaching out about automating your online orders and stock at Coastline Cafe.

So I can give you a useful answer, could you share the budget you have in mind?

Kind regards,
YOUR_NAME
```

**To:** ana@silvaco.example  
**Subject:** Thanks for getting in touch

```
Hi Ana,

Thanks for getting in touch about automating your client onboarding emails and connecting your forms to your CRM.

Could we set up a short call this week to talk it through? You can pick a time here: YOUR_BOOKING_LINK

Kind regards,
YOUR_NAME
```

### Checks

- AI calls made: 14 (the outage case was tried 3 times)
- Leads without a usable email sent to the AI: no
- Email addresses sent to the AI: no
- AI request: model=claude-opus-5-6, format=json_schema, effort=low, fallbacks=default, beta header=server-side-fallback-2026-07-01
- Gmail drafts created: 8, Gmail failures: 3 (3 tries for the failing case)
- Sheet rows written: 15 (includes the start-up probe)
- Formula in a form field stored as text: yes

All checks passed
