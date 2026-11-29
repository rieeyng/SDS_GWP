import "server-only";
import { getDb } from "./db/client";
import { auditLog } from "./db/schema";

/** Records an important action (who, what, when) in the audit log. */
export async function audit(
  userId: string | null,
  action: string,
  entity?: { type: string; id?: string },
  details?: Record<string, unknown>
) {
  const db = await getDb();
  await db.insert(auditLog).values({
    userId,
    action,
    entityType: entity?.type,
    entityId: entity?.id,
    details,
  });
}
