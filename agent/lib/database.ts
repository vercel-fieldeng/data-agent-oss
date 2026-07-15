import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import { neon } from "@neondatabase/serverless";

export const DATA_SNAPSHOT_DATE = "2026-06-30";
export const DATABASE_VERSION = "compass-seed-v2";

export const SCHEMA_SQL = `
CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  segment TEXT NOT NULL CHECK (segment IN ('SMB', 'Mid-market', 'Enterprise')),
  signed_up_at TEXT NOT NULL,
  region TEXT NOT NULL
);

CREATE TABLE customer_contacts (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  title TEXT NOT NULL,
  contact_type TEXT NOT NULL CHECK (contact_type IN ('economic_buyer', 'admin', 'champion')),
  is_primary INTEGER NOT NULL CHECK (is_primary IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE workspaces (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'archived'))
);

CREATE TABLE workspace_members (
  id INTEGER PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id),
  member_role TEXT NOT NULL CHECK (member_role IN ('admin', 'builder', 'viewer')),
  joined_at TEXT NOT NULL,
  last_active_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'invited', 'deactivated'))
);

CREATE TABLE plans (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  monthly_price REAL NOT NULL,
  tier INTEGER NOT NULL
);

CREATE TABLE product_features (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  product_area TEXT NOT NULL,
  launched_at TEXT NOT NULL,
  is_core INTEGER NOT NULL CHECK (is_core IN (0, 1))
);

CREATE TABLE subscriptions (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  plan_id INTEGER NOT NULL REFERENCES plans(id),
  status TEXT NOT NULL CHECK (status IN ('active', 'canceled')),
  started_at TEXT NOT NULL,
  canceled_at TEXT
);

CREATE TABLE contracts (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
  contract_start TEXT NOT NULL,
  contract_end TEXT NOT NULL,
  billing_period TEXT NOT NULL CHECK (billing_period IN ('monthly', 'annual')),
  seats INTEGER NOT NULL,
  discount_percent REAL NOT NULL CHECK (discount_percent >= 0 AND discount_percent < 100)
);

CREATE TABLE invoices (
  id INTEGER PRIMARY KEY,
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
  amount REAL NOT NULL,
  issued_at TEXT NOT NULL,
  due_at TEXT NOT NULL
);

CREATE TABLE credit_notes (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  amount REAL NOT NULL,
  reason TEXT NOT NULL,
  issued_at TEXT NOT NULL
);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  amount REAL NOT NULL,
  paid_at TEXT NOT NULL,
  method TEXT NOT NULL
);

CREATE TABLE support_tickets (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  opened_at TEXT NOT NULL,
  closed_at TEXT,
  category TEXT NOT NULL,
  priority TEXT NOT NULL
);

CREATE TABLE usage_events (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  event_type TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

CREATE TABLE feature_usage_daily (
  id INTEGER PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id),
  feature_id INTEGER NOT NULL REFERENCES product_features(id),
  usage_date TEXT NOT NULL,
  active_members INTEGER NOT NULL,
  event_count INTEGER NOT NULL,
  UNIQUE (workspace_id, feature_id, usage_date)
);

CREATE TABLE deals (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  rep_id INTEGER NOT NULL REFERENCES employees(id),
  stage TEXT NOT NULL,
  amount REAL NOT NULL,
  closed_at TEXT
);

CREATE TABLE employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  team TEXT NOT NULL
);

CREATE TABLE marketing_campaigns (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  channel TEXT NOT NULL,
  started_at TEXT NOT NULL,
  spend REAL NOT NULL
);

CREATE TABLE campaign_touches (
  id INTEGER PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES marketing_campaigns(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  touched_at TEXT NOT NULL
);

CREATE TABLE nps_responses (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 10),
  response_date TEXT NOT NULL,
  comment_category TEXT NOT NULL
);

CREATE TABLE churn_events (
  id INTEGER PRIMARY KEY,
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
  reason TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

CREATE INDEX idx_contacts_customer ON customer_contacts(customer_id);
CREATE INDEX idx_workspaces_customer ON workspaces(customer_id);
CREATE INDEX idx_members_workspace_status ON workspace_members(workspace_id, status);
CREATE INDEX idx_subscriptions_customer ON subscriptions(customer_id);
CREATE INDEX idx_contracts_subscription_dates ON contracts(subscription_id, contract_start, contract_end);
CREATE INDEX idx_invoices_subscription_date ON invoices(subscription_id, issued_at);
CREATE INDEX idx_credit_notes_invoice ON credit_notes(invoice_id);
CREATE INDEX idx_payments_invoice ON payments(invoice_id);
CREATE INDEX idx_tickets_customer_date ON support_tickets(customer_id, opened_at);
CREATE INDEX idx_usage_customer_date ON usage_events(customer_id, occurred_at);
CREATE INDEX idx_feature_usage_workspace_date ON feature_usage_daily(workspace_id, usage_date);
CREATE INDEX idx_touches_customer ON campaign_touches(customer_id);
CREATE INDEX idx_nps_customer_date ON nps_responses(customer_id, response_date);
`;

type QueryValue = unknown;
type QueryRow = Record<string, QueryValue>;

type SeedTable = {
  readonly name: string;
  readonly columns: string;
};

const ANALYTICS_SCHEMA = "analytics";
const NEON_DATABASE_VERSION = `${DATABASE_VERSION}-neon-v1`;
const ANALYTICS_TABLE_ORDER = [
  "customers",
  "employees",
  "plans",
  "product_features",
  "marketing_campaigns",
  "workspaces",
  "workspace_members",
  "customer_contacts",
  "subscriptions",
  "contracts",
  "invoices",
  "credit_notes",
  "payments",
  "support_tickets",
  "usage_events",
  "feature_usage_daily",
  "deals",
  "campaign_touches",
  "nps_responses",
  "churn_events",
] as const;

const SEED_TABLES: readonly SeedTable[] = [
  { name: "customers", columns: "id INTEGER, name TEXT, segment TEXT, signed_up_at TEXT, region TEXT" },
  { name: "employees", columns: "id INTEGER, name TEXT, role TEXT, team TEXT" },
  { name: "plans", columns: "id INTEGER, name TEXT, monthly_price DOUBLE PRECISION, tier INTEGER" },
  { name: "product_features", columns: "id INTEGER, name TEXT, product_area TEXT, launched_at TEXT, is_core INTEGER" },
  { name: "marketing_campaigns", columns: "id INTEGER, name TEXT, channel TEXT, started_at TEXT, spend DOUBLE PRECISION" },
  { name: "workspaces", columns: "id INTEGER, customer_id INTEGER, name TEXT, created_at TEXT, status TEXT" },
  { name: "workspace_members", columns: "id INTEGER, workspace_id INTEGER, member_role TEXT, joined_at TEXT, last_active_at TEXT, status TEXT" },
  { name: "customer_contacts", columns: "id INTEGER, customer_id INTEGER, name TEXT, email TEXT, title TEXT, contact_type TEXT, is_primary INTEGER, created_at TEXT" },
  { name: "subscriptions", columns: "id INTEGER, customer_id INTEGER, plan_id INTEGER, status TEXT, started_at TEXT, canceled_at TEXT" },
  { name: "contracts", columns: "id INTEGER, customer_id INTEGER, subscription_id INTEGER, contract_start TEXT, contract_end TEXT, billing_period TEXT, seats INTEGER, discount_percent DOUBLE PRECISION" },
  { name: "invoices", columns: "id INTEGER, subscription_id INTEGER, amount DOUBLE PRECISION, issued_at TEXT, due_at TEXT" },
  { name: "credit_notes", columns: "id INTEGER, invoice_id INTEGER, amount DOUBLE PRECISION, reason TEXT, issued_at TEXT" },
  { name: "payments", columns: "id INTEGER, invoice_id INTEGER, amount DOUBLE PRECISION, paid_at TEXT, method TEXT" },
  { name: "support_tickets", columns: "id INTEGER, customer_id INTEGER, opened_at TEXT, closed_at TEXT, category TEXT, priority TEXT" },
  { name: "usage_events", columns: "id INTEGER, customer_id INTEGER, event_type TEXT, occurred_at TEXT" },
  { name: "feature_usage_daily", columns: "id INTEGER, workspace_id INTEGER, feature_id INTEGER, usage_date TEXT, active_members INTEGER, event_count INTEGER" },
  { name: "deals", columns: "id INTEGER, customer_id INTEGER, rep_id INTEGER, stage TEXT, amount DOUBLE PRECISION, closed_at TEXT" },
  { name: "campaign_touches", columns: "id INTEGER, campaign_id INTEGER, customer_id INTEGER, touched_at TEXT" },
  { name: "nps_responses", columns: "id INTEGER, customer_id INTEGER, score INTEGER, response_date TEXT, comment_category TEXT" },
  { name: "churn_events", columns: "id INTEGER, subscription_id INTEGER, reason TEXT, occurred_at TEXT" },
] as const;

let database: DatabaseSync | undefined;
let neonInitialization:
  | Promise<{ readonly tableCount: number; readonly rowCount: number; readonly version: string }>
  | undefined;

export function getDatabase(): DatabaseSync {
  database ??= createSeededDatabase(":memory:");
  return database;
}

export function createDatabaseImage(): Uint8Array {
  const directory = mkdtempSync(join(tmpdir(), "compass-db-"));
  const path = join(directory, "compass.db");

  try {
    const imageDatabase = createSeededDatabase(path, false);
    imageDatabase.close();
    return new Uint8Array(readFileSync(path));
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
}

export async function ensureAnalyticsDatabase(): Promise<{
  readonly tableCount: number;
  readonly rowCount: number;
  readonly version: string;
}> {
  if (!neonInitialization) {
    neonInitialization = initializeAnalyticsDatabase().catch((error) => {
      neonInitialization = undefined;
      throw error;
    });
  }

  return neonInitialization;
}

export async function runReadOnlyQuery(sql: string, rowLimit = 250) {
  await ensureAnalyticsDatabase();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");

  const query = assertReadOnlySql(sql);
  const limitedQuery = /^EXPLAIN\b/i.test(query)
    ? query
    : `SELECT * FROM (${query}) AS data_agent_query LIMIT ${rowLimit + 1}`;
  const neonSql = neon(connectionString);
  const results = await neonSql.transaction(
    (transaction) => [
      transaction`SET LOCAL search_path TO analytics, pg_catalog`,
      transaction`SET LOCAL statement_timeout = '8000ms'`,
      transaction.query(limitedQuery),
    ],
    { fullResults: true, readOnly: true },
  );
  const result = results[2];
  if (!result) throw new Error("The analytics query returned no result.");

  const allRows = result.rows as Record<string, unknown>[];
  const truncated = allRows.length > rowLimit;
  const rows: QueryRow[] = allRows.slice(0, rowLimit).map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, toJsonValue(value)]),
    ),
  );

  return {
    columns: result.fields.map((field) => field.name),
    rows,
    rowCount: rows.length,
    truncated,
  };
}

export function assertReadOnlySql(sql: string): string {
  const withoutComments = sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--.*$/gm, " ")
    .trim()
    .replace(/;\s*$/, "")
    .trim();

  if (!withoutComments) {
    throw new Error("SQL cannot be empty.");
  }
  if (withoutComments.includes(";")) {
    throw new Error("Only one SQL statement is allowed.");
  }
  if (!/^(SELECT|WITH|EXPLAIN\s+(SELECT|WITH)\b)/i.test(withoutComments)) {
    throw new Error("Only SELECT, WITH, and EXPLAIN SELECT statements are allowed.");
  }
  if (/\b(ALTER|ANALYZE|CALL|COMMENT|COPY|CREATE|DELETE|DO|DROP|GRANT|INSERT|LOCK|MERGE|REFRESH|REINDEX|REPLACE|REVOKE|SET|TRUNCATE|UPDATE|VACUUM)\b/i.test(withoutComments)) {
    throw new Error("The analytics database is read-only.");
  }
  if (/\b(public|information_schema|pg_catalog|pg_toast)\s*\./i.test(withoutComments) || /\bcompass_(chats|conversations|messages)\b/i.test(withoutComments)) {
    throw new Error("Only the isolated analytics schema is available to this tool.");
  }
  if (/\b(pg_sleep|pg_read_file|pg_read_binary_file|pg_ls_dir|dblink)\s*\(/i.test(withoutComments)) {
    throw new Error("That database function is not available to this tool.");
  }

  return withoutComments;
}

async function initializeAnalyticsDatabase() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for the Neon analytics warehouse.");
  }

  const sql = neon(connectionString);
  for (const statement of postgresSchemaStatements()) {
    await sql.query(statement);
  }
  await sql`
    CREATE TABLE IF NOT EXISTS analytics.compass_seed_metadata (
      dataset TEXT PRIMARY KEY,
      version TEXT NOT NULL,
      table_count INTEGER NOT NULL,
      row_count INTEGER NOT NULL,
      seeded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  const metadata = await sql.query(
    `SELECT version, table_count, row_count
     FROM analytics.compass_seed_metadata
     WHERE dataset = $1`,
    ["compass"],
  ) as Array<{ version: string; table_count: number; row_count: number }>;
  const current = metadata[0];
  if (current?.version === NEON_DATABASE_VERSION) {
    return {
      version: current.version,
      tableCount: Number(current.table_count),
      rowCount: Number(current.row_count),
    };
  }

  let rowCount = 0;
  for (const table of SEED_TABLES) {
    const rows = seedRows(table.name);
    rowCount += rows.length;
    if (rows.length === 0) continue;
    await sql.query(
      `INSERT INTO analytics.${table.name}
       SELECT seed.*
       FROM jsonb_to_recordset($1::jsonb) AS seed(${table.columns})
       ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(rows)],
    );
  }

  await sql.query(
    `INSERT INTO analytics.compass_seed_metadata (
       dataset, version, table_count, row_count, seeded_at
     ) VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (dataset) DO UPDATE SET
       version = EXCLUDED.version,
       table_count = EXCLUDED.table_count,
       row_count = EXCLUDED.row_count,
       seeded_at = NOW()`,
    ["compass", NEON_DATABASE_VERSION, SEED_TABLES.length, rowCount],
  );

  return { version: NEON_DATABASE_VERSION, tableCount: SEED_TABLES.length, rowCount };
}

function postgresSchemaStatements(): readonly string[] {
  const statements = SCHEMA_SQL.split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
  const tables = new Map<string, string>();
  const indexes: string[] = [];

  for (const statement of statements) {
    const tableName = /^CREATE TABLE\s+([a-z_]+)/i.exec(statement)?.[1];
    if (tableName) {
      tables.set(tableName, qualifyAnalyticsStatement(statement));
    } else if (/^CREATE INDEX\b/i.test(statement)) {
      indexes.push(qualifyAnalyticsStatement(statement));
    }
  }

  return [
    `CREATE SCHEMA IF NOT EXISTS ${ANALYTICS_SCHEMA}`,
    ...ANALYTICS_TABLE_ORDER.map((name) => {
      const statement = tables.get(name);
      if (!statement) throw new Error(`Missing analytics table definition: ${name}`);
      return statement;
    }),
    ...indexes,
  ];
}

function qualifyAnalyticsStatement(statement: string): string {
  if (/^CREATE TABLE\b/i.test(statement)) {
    return statement
      .replace(/^CREATE TABLE\s+([a-z_]+)/i, "CREATE TABLE IF NOT EXISTS analytics.$1")
      .replace(/REFERENCES\s+([a-z_]+)/gi, "REFERENCES analytics.$1");
  }

  return statement
    .replace(/^CREATE INDEX\s+/i, "CREATE INDEX IF NOT EXISTS ")
    .replace(/\bON\s+([a-z_]+)/i, "ON analytics.$1");
}

function seedRows(tableName: string): readonly QueryRow[] {
  const rows = getDatabase().prepare(`SELECT * FROM ${tableName}`).all() as Record<
    string,
    SQLOutputValue
  >[];
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, toJsonValue(value)]),
    ),
  );
}

function createSeededDatabase(path: string, queryOnly = true): DatabaseSync {
  const db = new DatabaseSync(path, {
    defensive: true,
    enableDoubleQuotedStringLiterals: false,
    enableForeignKeyConstraints: true,
  });
  db.exec(SCHEMA_SQL);
  seedDatabase(db);
  if (queryOnly) db.exec("PRAGMA query_only = ON");
  return db;
}

function seedDatabase(db: DatabaseSync) {
  db.exec("BEGIN");

  try {
    const plans = [
      [1, "Starter", 49, 1],
      [2, "Growth", 199, 2],
      [3, "Scale", 599, 3],
      [4, "Enterprise", 1499, 4],
    ] as const;
    const insertPlan = db.prepare(
      "INSERT INTO plans (id, name, monthly_price, tier) VALUES (?, ?, ?, ?)",
    );
    for (const plan of plans) insertPlan.run(...plan);

    const productFeatures = [
      [1, "Dashboards", "Analytics", "2023-04-01", 1],
      [2, "Scheduled reports", "Analytics", "2023-09-15", 1],
      [3, "Data exports", "Data platform", "2024-01-20", 1],
      [4, "Workflow automation", "Automation", "2024-08-05", 0],
      [5, "Team collaboration", "Collaboration", "2025-02-10", 0],
      [6, "Public API", "Developer platform", "2025-07-14", 0],
    ] as const;
    const insertProductFeature = db.prepare(
      "INSERT INTO product_features (id, name, product_area, launched_at, is_core) VALUES (?, ?, ?, ?, ?)",
    );
    for (const feature of productFeatures) insertProductFeature.run(...feature);

    const employeeRows = [
      [1, "Maya Chen", "Account Executive", "Sales"],
      [2, "Noah Williams", "Account Executive", "Sales"],
      [3, "Priya Shah", "Enterprise AE", "Sales"],
      [4, "Eli Thompson", "Customer Success Manager", "Success"],
      [5, "Sofia Martinez", "Customer Success Manager", "Success"],
      [6, "Owen Brooks", "Support Lead", "Support"],
      [7, "Amara Okafor", "Growth Lead", "Marketing"],
      [8, "Lucas Bernard", "Finance Manager", "Finance"],
    ] as const;
    const insertEmployee = db.prepare(
      "INSERT INTO employees (id, name, role, team) VALUES (?, ?, ?, ?)",
    );
    for (const employee of employeeRows) insertEmployee.run(...employee);

    const campaigns = [
      [1, "Founders Field Guide", "Content", "2025-01-15", 18500],
      [2, "Scale Week", "Webinar", "2025-04-07", 26000],
      [3, "Ops Search", "Paid search", "2025-07-01", 34000],
      [4, "Benchmark 2026", "Content", "2025-10-20", 22000],
      [5, "Modern Data Roadshow", "Events", "2026-01-12", 52000],
      [6, "Expansion Playbook", "LinkedIn", "2026-04-06", 29500],
    ] as const;
    const insertCampaign = db.prepare(
      "INSERT INTO marketing_campaigns (id, name, channel, started_at, spend) VALUES (?, ?, ?, ?, ?)",
    );
    for (const campaign of campaigns) insertCampaign.run(...campaign);

    const insertCustomer = db.prepare(
      "INSERT INTO customers (id, name, segment, signed_up_at, region) VALUES (?, ?, ?, ?, ?)",
    );
    const insertContact = db.prepare(
      "INSERT INTO customer_contacts (id, customer_id, name, email, title, contact_type, is_primary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insertWorkspace = db.prepare(
      "INSERT INTO workspaces (id, customer_id, name, created_at, status) VALUES (?, ?, ?, ?, ?)",
    );
    const insertWorkspaceMember = db.prepare(
      "INSERT INTO workspace_members (id, workspace_id, member_role, joined_at, last_active_at, status) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertSubscription = db.prepare(
      "INSERT INTO subscriptions (id, customer_id, plan_id, status, started_at, canceled_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertContract = db.prepare(
      "INSERT INTO contracts (id, customer_id, subscription_id, contract_start, contract_end, billing_period, seats, discount_percent) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insertInvoice = db.prepare(
      "INSERT INTO invoices (id, subscription_id, amount, issued_at, due_at) VALUES (?, ?, ?, ?, ?)",
    );
    const insertCreditNote = db.prepare(
      "INSERT INTO credit_notes (id, invoice_id, amount, reason, issued_at) VALUES (?, ?, ?, ?, ?)",
    );
    const insertPayment = db.prepare(
      "INSERT INTO payments (id, invoice_id, amount, paid_at, method) VALUES (?, ?, ?, ?, ?)",
    );
    const insertTicket = db.prepare(
      "INSERT INTO support_tickets (id, customer_id, opened_at, closed_at, category, priority) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertUsage = db.prepare(
      "INSERT INTO usage_events (id, customer_id, event_type, occurred_at) VALUES (?, ?, ?, ?)",
    );
    const insertFeatureUsage = db.prepare(
      "INSERT INTO feature_usage_daily (id, workspace_id, feature_id, usage_date, active_members, event_count) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertDeal = db.prepare(
      "INSERT INTO deals (id, customer_id, rep_id, stage, amount, closed_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertTouch = db.prepare(
      "INSERT INTO campaign_touches (id, campaign_id, customer_id, touched_at) VALUES (?, ?, ?, ?)",
    );
    const insertNps = db.prepare(
      "INSERT INTO nps_responses (id, customer_id, score, response_date, comment_category) VALUES (?, ?, ?, ?, ?)",
    );
    const insertChurn = db.prepare(
      "INSERT INTO churn_events (id, subscription_id, reason, occurred_at) VALUES (?, ?, ?, ?)",
    );

    const firstNames = [
      "Atlas", "Beacon", "Cedar", "Drift", "Ember", "Fable", "Grove", "Harbor", "Indigo", "Juniper",
      "Kite", "Lumen", "Mosaic", "Northstar", "Orbit", "Pioneer", "Quartz", "Rivet", "Summit", "Tandem",
    ];
    const suffixes = ["Labs", "Systems", "Cloud", "Works", "Health", "Commerce"];
    const contactFirstNames = ["Avery", "Blake", "Cameron", "Drew", "Emery", "Frankie", "Gray", "Hayden"];
    const contactLastNames = ["Adams", "Bennett", "Cruz", "Diaz", "Evans", "Foster", "Gupta", "Hughes"];
    const regions = ["North America", "EMEA", "APAC", "Latin America"];
    const ticketCategories = ["Billing", "Integration", "Performance", "How-to", "Permissions"];
    const churnReasons = ["Budget cuts", "Missing integration", "Low adoption", "Switched provider", "Company closed"];
    const paymentMethods = ["card", "ach", "wire"];
    const usageTypes = ["login", "dashboard_view", "report_created", "export", "automation_run", "api_call"];
    const npsCategories = ["product_value", "ease_of_use", "missing_feature", "support_experience", "pricing"];
    const creditReasons = ["service_credit", "billing_adjustment", "duplicate_charge"];

    let contactId = 1;
    let contractId = 1;
    let creditNoteId = 1;
    let featureUsageId = 1;
    let invoiceId = 1;
    let npsId = 1;
    let paymentId = 1;
    let ticketId = 1;
    let usageId = 1;
    let touchId = 1;
    let workspaceMemberId = 1;

    for (let customerId = 1; customerId <= 144; customerId += 1) {
      const signupMonth = (customerId * 7) % 20;
      const signupDay = 3 + ((customerId * 11) % 22);
      const signedUpAt = dateInMonth(addMonths("2024-10-01", signupMonth), signupDay);
      const segment = customerId % 12 === 0 ? "Enterprise" : customerId % 4 === 0 ? "Mid-market" : "SMB";
      const planId = segment === "Enterprise" ? 4 : segment === "Mid-market" ? (customerId % 3 === 0 ? 3 : 2) : (customerId % 5 === 0 ? 2 : 1);
      const startedAt = addDays(signedUpAt, 3 + (customerId % 12));
      const churns = customerId % 9 === 0 || customerId % 17 === 0;
      const candidateCancel = addMonths(startOfMonth(startedAt), 5 + (customerId % 9));
      const canceledAt = churns && candidateCancel <= DATA_SNAPSHOT_DATE ? dateInMonth(candidateCancel, 12 + (customerId % 12)) : null;
      const status = canceledAt ? "canceled" : "active";
      const name = `${firstNames[(customerId - 1) % firstNames.length]} ${suffixes[Math.floor((customerId - 1) / firstNames.length) % suffixes.length]}${customerId > 120 ? ` ${customerId}` : ""}`;

      insertCustomer.run(customerId, name, segment, signedUpAt, regions[(customerId * 3) % regions.length]);
      insertSubscription.run(customerId, customerId, planId, status, startedAt, canceledAt);

      const planPrice = plans[planId - 1][2];
      const seats = segment === "Enterprise" ? 90 + (customerId % 61) : segment === "Mid-market" ? 24 + (customerId % 29) : 5 + (customerId % 13);
      const discountPercent = segment === "Enterprise" ? 10 + (customerId % 6) : segment === "Mid-market" ? 4 + (customerId % 4) : customerId % 10 === 0 ? 3 : 0;
      const contractedMonthlyPrice = roundCurrency(planPrice * (1 - discountPercent / 100));
      const companyDomain = `${slugify(name)}.example`;

      for (let contact = 0; contact < 2; contact += 1) {
        const contactName = `${contactFirstNames[(customerId + contact) % contactFirstNames.length]} ${contactLastNames[(customerId * 3 + contact) % contactLastNames.length]}`;
        const contactType = contact === 0 ? "economic_buyer" : customerId % 3 === 0 ? "champion" : "admin";
        const title = contactType === "economic_buyer" ? (segment === "Enterprise" ? "VP Operations" : "Head of Operations") : contactType === "champion" ? "Analytics Lead" : "Workspace Administrator";
        insertContact.run(
          contactId,
          customerId,
          contactName,
          `${slugify(contactName)}@${companyDomain}`,
          title,
          contactType,
          contact === 0 ? 1 : 0,
          addDays(signedUpAt, contact),
        );
        contactId += 1;
      }

      const primaryWorkspaceId = customerId;
      insertWorkspace.run(primaryWorkspaceId, customerId, `${name} — Production`, startedAt, "active");
      if (segment === "Enterprise") {
        insertWorkspace.run(
          1000 + customerId,
          customerId,
          `${name} — Sandbox`,
          addDays(startedAt, 14),
          customerId % 24 === 0 ? "archived" : "active",
        );
      }

      for (let member = 0; member < seats; member += 1) {
        const memberStatus = member % 19 === 0 ? "invited" : canceledAt && member % 5 === 0 ? "deactivated" : "active";
        const lastActiveAt = memberStatus === "invited" ? null : `${addDays(canceledAt ?? DATA_SNAPSHOT_DATE, -(2 + (member % 43)))}T${String(8 + (member % 10)).padStart(2, "0")}:00:00Z`;
        insertWorkspaceMember.run(
          workspaceMemberId,
          primaryWorkspaceId,
          member === 0 ? "admin" : member % 5 === 0 ? "viewer" : "builder",
          `${addDays(startedAt, member % 90)}T09:00:00Z`,
          lastActiveAt,
          memberStatus,
        );
        workspaceMemberId += 1;
      }

      const contractThrough = canceledAt ?? DATA_SNAPSHOT_DATE;
      for (let contractStart = startedAt; contractStart <= contractThrough; ) {
        const contractEnd = addDays(addMonthsExact(contractStart, 12), -1);
        insertContract.run(
          contractId,
          customerId,
          customerId,
          contractStart,
          contractEnd,
          segment === "SMB" ? "monthly" : "annual",
          seats,
          discountPercent,
        );
        contractId += 1;
        contractStart = addDays(contractEnd, 1);
      }

      const lastBillingMonth = startOfMonth(canceledAt ?? DATA_SNAPSHOT_DATE);
      for (let invoiceMonth = startOfMonth(startedAt); invoiceMonth <= lastBillingMonth; invoiceMonth = addMonths(invoiceMonth, 1)) {
        const issuedAt = dateInMonth(invoiceMonth, 1 + (customerId % 3));
        const dueAt = addDays(issuedAt, 14);
        const currentInvoiceId = invoiceId;
        insertInvoice.run(currentInvoiceId, customerId, contractedMonthlyPrice, issuedAt, dueAt);

        let creditAmount = 0;
        if ((customerId * 13 + monthNumber(invoiceMonth)) % 47 === 0) {
          creditAmount = roundCurrency(contractedMonthlyPrice * (0.08 + (customerId % 3) * 0.02));
          insertCreditNote.run(
            creditNoteId,
            currentInvoiceId,
            creditAmount,
            creditReasons[(customerId + monthNumber(invoiceMonth)) % creditReasons.length],
            addDays(issuedAt, 3),
          );
          creditNoteId += 1;
        }

        const shouldPay = !(customerId % 19 === 0 && invoiceMonth >= "2026-04-01");
        if (shouldPay) {
          insertPayment.run(
            paymentId,
            currentInvoiceId,
            roundCurrency(contractedMonthlyPrice - creditAmount),
            addDays(issuedAt, 2 + ((customerId + currentInvoiceId) % 11)),
            paymentMethods[(customerId + currentInvoiceId) % paymentMethods.length],
          );
          paymentId += 1;
        }
        invoiceId += 1;

        const activeMonth = invoiceMonth <= lastBillingMonth;
        if (activeMonth) {
          const isPreChurnWindow = Boolean(
            canceledAt && invoiceMonth >= addMonths(startOfMonth(canceledAt), -2),
          );
          const eventCount = isPreChurnWindow ? 1 : 2 + ((customerId + monthNumber(invoiceMonth)) % 5);
          for (let event = 0; event < eventCount; event += 1) {
            insertUsage.run(
              usageId,
              customerId,
              usageTypes[(customerId + event + monthNumber(invoiceMonth)) % usageTypes.length],
              `${dateInMonth(invoiceMonth, 4 + ((event * 5 + customerId) % 23))}T${String(8 + (event % 10)).padStart(2, "0")}:00:00Z`,
            );
            usageId += 1;
          }

          const availableFeatures = productFeatures.filter((feature) => feature[3] <= invoiceMonth);
          const featuresThisMonth = Math.min(3, availableFeatures.length);
          for (let featureOffset = 0; featureOffset < featuresThisMonth; featureOffset += 1) {
            const feature = availableFeatures[
              (customerId + monthNumber(invoiceMonth) + featureOffset) % availableFeatures.length
            ];
            const adoptionRate = isPreChurnWindow ? 0.08 : 0.22 + ((customerId + feature[0]) % 5) * 0.09;
            const activeMembers = Math.max(1, Math.round(seats * adoptionRate));
            insertFeatureUsage.run(
              featureUsageId,
              primaryWorkspaceId,
              feature[0],
              dateInMonth(invoiceMonth, 10 + featureOffset * 4),
              activeMembers,
              activeMembers * (2 + ((customerId + feature[0]) % 7)),
            );
            featureUsageId += 1;
          }
        }
      }

      const ticketCount = canceledAt ? 5 + (customerId % 3) : customerId % 11 === 0 ? 4 : customerId % 4;
      for (let ticket = 0; ticket < ticketCount; ticket += 1) {
        const openedAt = addDays(startedAt, 28 + ticket * 67 + (customerId % 19));
        if (openedAt > DATA_SNAPSHOT_DATE) continue;
        const remainsOpen = (customerId + ticket) % 13 === 0;
        insertTicket.run(
          ticketId,
          customerId,
          `${openedAt}T${String(9 + ticket).padStart(2, "0")}:30:00Z`,
          remainsOpen ? null : `${addDays(openedAt, 1 + ((customerId + ticket) % 8))}T16:00:00Z`,
          ticketCategories[(customerId + ticket) % ticketCategories.length],
          (customerId + ticket) % 10 === 0 ? "urgent" : (customerId + ticket) % 4 === 0 ? "high" : "normal",
        );
        ticketId += 1;
      }

      for (const responseOffset of [90, 270]) {
        const responseDate = addDays(startedAt, responseOffset + (customerId % 17));
        if (responseDate > DATA_SNAPSHOT_DATE || (canceledAt && responseDate > canceledAt)) continue;
        const score = canceledAt ? 3 + ((customerId + responseOffset) % 4) : 7 + ((customerId + responseOffset) % 4);
        insertNps.run(
          npsId,
          customerId,
          score,
          responseDate,
          canceledAt && score <= 6 ? npsCategories[2 + (customerId % 3)] : npsCategories[customerId % 2],
        );
        npsId += 1;
      }

      const stage = customerId > 132 ? "open" : customerId % 7 === 0 ? "lost" : "won";
      const closedAt = stage === "open" ? null : addDays(signedUpAt, -5 + (customerId % 18));
      insertDeal.run(
        customerId,
        customerId,
        1 + (customerId % 3),
        stage,
        roundCurrency(contractedMonthlyPrice * 12 * (segment === "Enterprise" ? 1.15 : 1)),
        closedAt,
      );

      const campaignId = 1 + (customerId % campaigns.length);
      insertTouch.run(touchId, campaignId, customerId, addDays(signedUpAt, -8 - (customerId % 20)));
      touchId += 1;
      if (customerId % 5 === 0) {
        insertTouch.run(touchId, 1 + ((campaignId + 1) % campaigns.length), customerId, addDays(signedUpAt, -2));
        touchId += 1;
      }

      if (canceledAt) {
        insertChurn.run(customerId, customerId, churnReasons[customerId % churnReasons.length], canceledAt);
      }
    }

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function toJsonValue(value: unknown): QueryValue {
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString("base64");
  if (typeof value === "bigint") return value.toString();
  return value;
}

function startOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

function addMonths(date: string, amount: number): string {
  const value = new Date(`${startOfMonth(date)}T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + amount);
  return value.toISOString().slice(0, 10);
}

function addMonthsExact(date: string, amount: number): string {
  const value = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + amount);
  return value.toISOString().slice(0, 10);
}

function addDays(date: string, amount: number): string {
  const value = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

function dateInMonth(month: string, day: number): string {
  return `${month.slice(0, 8)}${String(day).padStart(2, "0")}`;
}

function monthNumber(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/^\d+/, "company");
}
