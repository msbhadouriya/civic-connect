import { loadConfig } from "../config/env.ts";
import { uuid } from "../auth/token.ts";
import { loadTrustedEvidence } from "./storage.ts";
import { inspectEvidenceRecovery } from "./workflow.ts";

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && !["--dry-run", "--probe"].includes(args[0]))) {
    console.error("Use --dry-run or --probe. This command is read-only.");
    process.exitCode = 1;
    return;
  }
  const trusted = loadTrustedEvidence(loadConfig());
  if (!trusted) {
    console.error("Evidence Storage is disabled. Configure the approved backend-only credential first.");
    process.exitCode = 1;
    return;
  }
  if (!(await trusted.verifyBuckets())) {
    console.error("The linked evidence bucket checks failed.");
    process.exitCode = 1;
    return;
  }
  if (args[0] === "--probe") {
    console.log("Both linked evidence buckets passed the read-only access and privacy checks.");
    return;
  }
  const rows = await inspectEvidenceRecovery(trusted.dependencies.operations, 100);
  const items = rows.map(row => {
    if (!uuid.safeParse(row.operation_id).success || !["recovery", "pending"].includes(row.operation_state) ||
        typeof row.object_present !== "boolean" || typeof row.referenced !== "boolean") {
      throw new Error("Invalid reconciliation response.");
    }
    return {
      id: row.operation_id, state: row.operation_state, objectPresent: row.object_present,
      referenced: row.referenced,
      action: row.referenced ? "preserve_completed_reference" :
        row.object_present ? "review_bytes_and_current_authorization" : "review_missing_object",
    };
  });
  console.log(JSON.stringify({ mode: "dry-run", items }, null, 2));
}

void main().catch(() => {
  console.error("Evidence reconciliation could not be verified.");
  process.exitCode = 1;
});
