# Data Agent

**A compact AI business analyst built with [Eve](https://github.com/vercel/eve), Next.js, and Neon.**

Ask a business question in plain English. Data Agent finds the right metric definition and tables, writes and validates read-only SQL, then returns an evidence-backed answer or shareable report.

`question → domain skill → semantic discovery → read-only SQL → validation → answer/report`

## Capabilities

| Area | What it does |
| --- | --- |
| Revenue | MRR, ARR, billing, credits, collections, and trends |
| Retention | Logo/revenue churn, GRR, retention, and cohorts |
| Customer health | Adoption, seats, usage, support, NPS, churn signals, and risk |
| Go-to-market | Pipeline, win rate, ACV, campaign attribution, funnel, and rep/team performance |
| Outputs | Concise answers, comparison/cohort tables, Markdown reports, sparklines, and weekly business digests |
| Interfaces | Web chat, Slack mentions/DMs/threads, scheduled Slack reports, plus a scaffolded Twilio/WhatsApp adapter |
| Workspace | Searchable database explorer, table previews, source viewer, and request-lifecycle viewer |
| Memory | Resumable Neon-backed chats, normalized web/Slack history, deletion, and retry-safe Slack ingestion |
| Reliability | Focused domain skills, typed tools, metric checks, three behavioral evals, and explicit assumptions |
| Safety | Network-denied discovery sandbox; isolated, read-only analytics schema; 8-second timeout; 250-row limit |

The included deterministic SaaS warehouse contains **20 tables / 19,242 synthetic rows** through **2026-06-30**, covering customers, subscriptions, contracts, invoices, payments, usage, seats, features, support, NPS, churn, deals, reps, campaigns, and attribution touches.

## Run locally

Requires Node 24, pnpm, a Neon Postgres database, and either `eve link` or an AI Gateway key.

```bash
pnpm install
pnpm exec eve link                 # or set AI_GATEWAY_API_KEY
cp .env.example .env.local         # set DATABASE_URL
pnpm db:migrate
pnpm dev
```

Open [localhost:3000](http://localhost:3000), [`/data`](http://localhost:3000/data) for the warehouse, or [`/code`](http://localhost:3000/code) for the implementation.

## Optional channels

- **Slack:** create a Vercel Connect Slack credential, attach its trigger to `/eve/v1/slack`, and set `COMPASS_SLACK_CONNECT_ID`.
- **Monday digest:** set `COMPASS_SLACK_DIGEST_CHANNEL_ID` and `CRON_SECRET`; `vercel.json` schedules 09:00 Pacific delivery.
- **WhatsApp:** the Twilio adapter lives at `POST /eve/v1/whatsapp/messages`; onboarding and end-to-end validation are not included yet.

The web channel is intentionally public for this synthetic demo. Add authentication and retention rules before connecting real data.

## Try it

- `How has contracted MRR changed over the last six months?`
- `What are the strongest leading indicators of churn?`
- `Which campaigns produced the best last-touch pipeline ROI?`
- `Build a weekly business health brief for leadership.`

## Verify

```bash
pnpm exec tsc --noEmit
pnpm lint
pnpm build
pnpm exec eve eval mrr-workflow
```
