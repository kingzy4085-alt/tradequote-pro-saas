const fs = require("fs");

let input = {};
try {
  const raw = fs.readFileSync(0, "utf8");
  input = raw ? JSON.parse(raw) : {};
} catch (error) {
  console.error("Safety hook could not parse tool input: " + error.message);
  process.exit(2);
}

const tool = String(input.tool_name || input.toolName || "");
const args = input.tool_input || input.toolInput || {};
const command = String(args.command || args.script || "");
const filePath = String(args.file_path || args.path || "").replace(/\\/g, "/");
const content = String(args.content || args.new_string || args.replacement || "");
const combined = `${command}\n${filePath}\n${content}`;

const deny = (reason) => {
  console.error("BLOCKED BY TRADEQUOTE SAFETY GUARD: " + reason);
  process.exit(2);
};

const destructive = [
  /git\s+reset\s+--hard/i,
  /git\s+clean(?:\s|$)/i,
  /git\s+checkout\s+--\s*\./i,
  /git\s+restore\s+\./i,
  /git\s+push\b[^\n]*(?:--force|-f\b)/i,
  /git\s+add\s+(?:\.|-A|--all)(?:\s|$)/i,
  /\brm\s+-rf\b/i,
  /Remove-Item\b[^\n]*\s-Recurse\b[^\n]*\s-Force\b/i,
  /\bDROP\s+(?:TABLE|SCHEMA|DATABASE|COLUMN)\b/i,
  /\bTRUNCATE\b/i
];

for (const pattern of destructive) {
  if (pattern.test(combined)) deny(`dangerous operation matched ${pattern}`);
}

const productionWrite = /supabase\s+(?:db\s+push|migration\s+repair)\b/i;
if (productionWrite.test(command) && !/--dry-run/i.test(command)) {
  if (process.env.CLAUDE_PROD_WRITE_APPROVED !== "YES") {
    deny("Production Supabase writes require explicit human approval and CLAUDE_PROD_WRITE_APPROVED=YES for that one command.");
  }
}

if (/supabase\/migrations\/20261124054815_restore_production_job_cost_rollup\.sql$/i.test(filePath)) {
  deny("The already-deployed migration 20261124054815 is protected from edits. Create a new forward migration instead.");
}

if (/(^|\/)(\.env(?:\..*)?|playwright\/\.auth\/.*|.*storageState.*\.json)$/i.test(filePath)) {
  deny("Secrets or browser authentication state must not be written by an agent.");
}

if (/(service_role|SUPABASE_SERVICE_ROLE_KEY|STRIPE_SECRET_KEY|DATABASE_PASSWORD|SUPABASE_ACCESS_TOKEN)\s*[=:]/i.test(content)) {
  deny("Possible secret material detected in file content.");
}

process.exit(0);
