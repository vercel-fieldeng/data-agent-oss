# Data Agent

Data Agent is a text-to-SQL business analyst built as a compact, public Eve demo. Ask a question from the web UI or Slack; Data Agent resolves the business meaning through a typed semantic-discovery tool, runs read-only SQL against a realistic SaaS warehouse, validates the result, and produces a shareable report.

The demo uses Neon for both the analytics warehouse and durable conversations. A deterministic SQLite image remains inside the network-denied Eve sandbox only so semantic discovery can inspect the same schema without receiving database credentials.

## What the demo shows

| Eve capability | Data Agent implementation |
| --- | --- |
| Typed tools | `semantic_discovery`, `run_sql`, and `generate_report` with Zod inputs and controlled outputs |
| Read-only controls | Analytics SQL runs in a read-only Neon transaction with an isolated schema, statement timeout, and row limit |
| Semantic layer | `semantic_discovery` wraps Eve's Bash tool and freely explores the seeded database workspace and authored semantic files |
| Skills | Focused revenue, retention, customer-health, and go-to-market methods load only when relevant |
| Channels | Same agent over the Eve web channel and Slack; the Twilio/WhatsApp adapter is scaffolded for a future demo |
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
cp .env.example .env.local # add DATABASE_URL
pnpm db:migrate
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Good first prompts:

- `What is our MRR trend over the last two quarters? Build me a private report.`
- `Is declining product usage an early signal of churn?`
- `Which campaigns produced the most won pipeline per dollar of spend?`
- `Create a team-ready business health digest with MRR, churn, and ticket volume.`
- `Compare enterprise win rate and ACV by sales team.`

The fourth prompt demonstrates report generation from verified query results.

## Neon analytics and conversation storage

Add the Neon connection string as a secret environment variable. It is never committed to this public repository:

```dotenv
DATABASE_URL=postgresql://user:password@host/database?sslmode=require
```

Initialize or update the deterministic warehouse explicitly after connecting a new database:

```bash
pnpm db:migrate
```

The migration is idempotent. It creates an isolated `analytics` schema, loads 19,242 synthetic rows across 20 tables, and records the seed version. `run_sql` lazily runs the same check before its first query, so a missed deploy-time migration self-heals. Agent-generated SQL can only use the analytics schema; the public chat tables are rejected by the tool before execution.

Conversation storage has two complementary forms:

- `compass_chats` keeps the complete Eve event log, rendered `messages JSONB` array, and continuation cursor as a resumable web-chat checkpoint.
- `compass_conversations` and `compass_messages` keep one row per conversation/message. Each canonical message payload is stored in `content JSONB`; relational identifiers provide ordering, channel filtering, and idempotent Slack retry handling.

Web snapshots reconcile their normalized rows on every completed turn. Slack mentions, DMs, and assistant replies upsert by Slack message timestamp, so connector retries do not duplicate messages. Deleting a web chat also deletes its normalized messages.

Anonymous demo chats are scoped with a random, HTTP-only browser cookie. Before using real customer data, replace that visitor boundary and the public Eve channel with your authentication provider, and define retention/deletion rules for stored message content.

## Slack setup

Data Agent uses Vercel Connect for Slack credentials and verified webhook forwarding. The frictionless internal-demo path requires at least the Member role on the Vercel team and only the connector's default auto-approved Slack scopes. Do not add message search or broader workspace-data scopes for this demo.

From this linked repository, create the Slack connector:

```bash
vercel connect create slack --name data-agent-demo --triggers
```

In the authorization page, select the **Vercel** Slack workspace, keep the default scopes, and create the connector. Copy the exact UID returned by the CLI; it should be `slack/data-agent-demo` unless the name had to change.

The create command initially uses Vercel Connect's default trigger path. Reattach the connector to Eve's Slack route for Production:

```bash
vercel connect detach slack/data-agent-demo --project data-agent-oss --yes
vercel connect attach slack/data-agent-demo \
  --project data-agent-oss \
  --environment production \
  --triggers \
  --trigger-path /eve/v1/slack \
  --yes
```

Add the non-secret connector UID to the Production environment and deploy:

```bash
vercel env add COMPASS_SLACK_CONNECT_ID production \
  --value slack/data-agent-demo \
  --no-sensitive \
  --yes
VERCEL_USE_EXPERIMENTAL_FRAMEWORKS=1 vercel deploy --prod
```

Invite `@data-agent-demo` to a test channel and mention it with a business question. Replies stay in the Slack thread, and subsequent mentions inject only messages since the agent's previous reply. Direct messages use the same analysis flow.

If the app does not reply, confirm that `vercel connect list` shows the connector on `data-agent-oss`, `vercel env ls` includes `COMPASS_SLACK_CONNECT_ID` for Production, and the trigger destination is `/eve/v1/slack`. If Slack requests manual approval, remove any non-default scopes and recreate the connector through the frictionless path.

### Scheduled Monday report

The weekly schedule posts a clearly labeled **Monday Business Report** at 09:00 Pacific time. It handles both PST and daylight saving time, summarizes the latest four complete weeks against the preceding four, labels the output as an automated weekly update, and states the synthetic dataset's latest available date.

The project-level Vercel Cron in `vercel.json` calls a secret-protected Eve channel route, which hands the durable report run to the existing Slack channel. `CRON_SECRET` is sensitive; Vercel sends it as a bearer token on scheduled requests. `COMPASS_SLACK_DIGEST_CHANNEL_ID` is only a destination identifier and is not sensitive.

Invite `@data-agent-demo` to the destination channel, then copy the channel ID from **Channel details → About → Copy channel ID**. It starts with `C`. Add that non-secret ID to Production and redeploy so the new deployment receives it:

```bash
vercel env add COMPASS_SLACK_DIGEST_CHANNEL_ID production \
  --value C0123ABC \
  --no-sensitive \
  --yes
vercel env add CRON_SECRET production
VERCEL_USE_EXPERIMENTAL_FRAMEWORKS=1 vercel deploy --prod
```

Leaving `COMPASS_SLACK_DIGEST_CHANNEL_ID` unset makes the schedule a safe no-op. After deployment, confirm its registration under **Vercel project → Settings → Cron Jobs** and execution history under **Observability → Cron Jobs**.

Vercel calls the route at both possible UTC equivalents of 09:00 Pacific. The Eve route posts only when `America/Los_Angeles` local time is Monday at 09:00, so exactly one invocation sends the report across both standard and daylight saving time.

To exercise the protected route immediately, use the authenticated `force=1` override. It is still protected by `CRON_SECRET`:

```bash
curl \
  -H "Authorization: Bearer $CRON_SECRET" \
  "http://localhost:3000/eve/v1/scheduled-report/monday-business-report?force=1"
```

## WhatsApp (coming soon)

The WhatsApp adapter remains scaffolded on Eve's Twilio channel at:

```text
POST /eve/v1/whatsapp/messages
```

WhatsApp is not part of the current demo. Leave the Twilio environment variables unset; sender onboarding and end-to-end validation will be completed in a later launch.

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
│   ├── scheduled-report.ts
│   ├── slack.ts
│   └── whatsapp.ts
├── lib/database.ts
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
├── chat-store.ts    # Eve web-chat checkpoints in Neon
├── conversation-store.ts # normalized web/Slack messages with JSONB payloads
└── chat-types.ts
scripts/
└── migrate-neon.mts # idempotent synthetic warehouse migration
vercel.json           # Monday 09:00 Pacific cron registration
```
