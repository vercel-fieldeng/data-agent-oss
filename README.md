# Data Agent

Data Agent is a text-to-SQL business analyst built as a compact, public Eve demo. Ask a question from the web UI, Slack, or WhatsApp; Data Agent resolves the business meaning through a typed semantic-discovery tool, runs read-only SQL against a realistic SaaS warehouse, validates the result, and produces a shareable report.

The analytics demo is self-contained: it seeds a deterministic, read-only SQLite database in-process. Web chat history is stored separately in Neon when `DATABASE_URL` is configured.

## What the demo shows

| Eve capability | Data Agent implementation |
| --- | --- |
| Typed tools | `semantic_discovery`, `run_sql`, and `generate_report` with Zod inputs and controlled outputs |
| Read-only controls | SQL is limited to read-only statements and report generation writes only to the session sandbox |
| Semantic layer | `semantic_discovery` wraps Eve's Bash tool and freely explores the seeded database workspace and authored semantic files |
| Skills | Focused revenue, retention, customer-health, and go-to-market methods load only when relevant |
| Channels | Same agent over the Eve web channel, Slack, and Twilio/WhatsApp |
| Schedules | A Monday business-health digest can proactively post to Slack |
| Evals | Core analysis workflows and tool use live under `evals/` |

## The synthetic warehouse

The seed contains 20 related tables and complete data through June 30, 2026:

```text
customers
├──< customer_contacts
├──< workspaces ──< workspace_members
│                 └──< feature_usage_daily >── product_features
├──< subscriptions >── plans
│   ├──< contracts
│   ├──< invoices ──< payments
│   │               └──< credit_notes
│   └──< churn_events
├──< support_tickets
├──< usage_events
├──< nps_responses
├──< deals >── employees
└──< campaign_touches >── marketing_campaigns
```

The generated dataset has 144 customers, 156 workspaces, 3,558 member seats, 4,686 feature-usage rows, 202 contract terms, and 1,562 invoices. Contracted MRR is deliberately not stored: Data Agent has to resolve the historical subscription and contract term, apply the plan price and contract discount, and validate that each subscription contributes once.

The semantic-discovery tool is a named wrapper around Eve's Bash tool. Its network-denied sandbox is preloaded with `compass.db`, `semantic_layer.md`, `business_context.md`, and `samples.md`. The agent can make as many focused, read-only shell calls as useful—locating files, searching definitions, and inspecting related context—before it writes SQL.

## Run locally

Prerequisites: Node 24 and pnpm.

```bash
pnpm install
pnpm exec eve link # or set AI_GATEWAY_API_KEY
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Good first prompts:

- `What is our MRR trend over the last two quarters? Build me a private report.`
- `Is declining product usage an early signal of churn?`
- `Which campaigns produced the most won pipeline per dollar of spend?`
- `Create a team-ready business health digest with MRR, churn, and ticket volume.`
- `Compare enterprise win rate and ACV by sales team.`

The fourth prompt demonstrates report generation from verified query results.

## Chat history with Neon

SQLite is a good fit for the seeded analytics warehouse because Data Agent rebuilds the same read-only dataset on each cold start. It is not used for durable chat writes on Vercel. Add a Neon connection string to store the conversation list, Eve event log, rendered messages, and complete continuation cursor:

```dotenv
DATABASE_URL=postgresql://user:password@host/database?sslmode=require
```

The first chat API request creates the `compass_chats` table and its owner/update index. No separate migration command is needed for this demo. Until `DATABASE_URL` is present, the app remains usable and labels history as unsaved in the sidebar.

Anonymous demo chats are scoped with a random, HTTP-only browser cookie. Before using real customer data, replace that visitor boundary and the public Eve channel with your authentication provider.

## Optional Slack setup

Data Agent uses Vercel Connect for Slack credentials. Create and attach a Connect client, then set its ID and a destination channel:

```bash
vercel connect create slack --triggers
vercel connect detach <connect-id> --yes
vercel connect attach <connect-id> --triggers --trigger-path /eve/v1/slack --yes
```

```dotenv
COMPASS_SLACK_CONNECT_ID=slack/compass
COMPASS_SLACK_DIGEST_CHANNEL_ID=C0123ABC
```

Slack mentions and DMs use the same analysis flow.

To exercise the weekly schedule immediately in development:

```bash
curl -X POST http://localhost:3000/eve/v1/dev/schedules/weekly_business_digest
```

Production runs it Mondays at `16:00 UTC` (09:00 Pacific during daylight saving time). If `COMPASS_SLACK_DIGEST_CHANNEL_ID` is unset, the schedule safely does nothing.

## Optional WhatsApp setup

The WhatsApp adapter uses Eve's Twilio channel at:

```text
POST /eve/v1/whatsapp/messages
```

Configure a Twilio WhatsApp sender and set:

```dotenv
TWILIO_ACCOUNT_SID=AC...
TWILIO_AUTH_TOKEN=...
COMPASS_TWILIO_FROM=whatsapp:+14155238886
COMPASS_TWILIO_ALLOW_FROM=whatsapp:+15551234567
```

Multiple allowed senders can be comma-separated.

## Verify and evaluate

```bash
pnpm exec tsc --noEmit
pnpm lint
pnpm exec eve info
pnpm build
pnpm exec eve eval mrr-workflow
```

The evals call the configured model and exercise the real HTTP/session runtime. They are intentionally behavioral rather than mocked because the point is to catch changes in delegation and tool use.

## Project layout

```text
agent/
├── agent.ts
├── instructions.md
├── channels/
│   ├── eve.ts
│   ├── slack.ts
│   └── whatsapp.ts
├── lib/database.ts
├── schedules/weekly_business_digest.ts
├── sandbox/
│   ├── sandbox.ts
│   └── workspace/       # seeded semantic layer and discovery helper
├── skills/
│   ├── customer_health/
│   ├── go_to_market/
│   ├── retention_cohorts/
│   └── revenue_metrics/
└── tools/
    ├── semantic_discovery.ts
    ├── generate_report.ts
    └── run_sql.ts
evals/
app/
├── api/chats/       # Neon-backed chat/session routes
└── page.tsx         # Minimal chat UI and recent-session sidebar
lib/
├── chat-store.ts    # Neon schema and queries
└── chat-types.ts
```

## Moving the analytics warehouse to Neon later

Keep the `run_sql` tool contract and replace `agent/lib/database.ts` with a Neon read-only connection. Use a database role that cannot mutate data, and enforce a statement timeout and row limit. Update `semantic_discovery` from the same reviewed migration so database credentials and live schema access never need to enter the model context.
