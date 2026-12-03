-- Security hardening for local government hosting
-- 1. Pause an account for 15 minutes after 10 wrong passwords in a row.
ALTER TABLE "User"
ADD COLUMN "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lockedUntil" TIMESTAMP(3);

-- 2. End an admin session after 30 minutes without activity.
ALTER TABLE "AdminProfile"
ADD COLUMN "lastActiveAt" TIMESTAMP(3);

-- 3. Admin audit log: a permanent record of what admins do.
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "adminUserId" TEXT,
    "adminEmail" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "method" TEXT,
    "path" TEXT,
    "statusCode" INTEGER,
    "ip" TEXT,
    "userAgent" TEXT,
    "details" JSONB,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt");
CREATE INDEX "AdminAuditLog_adminUserId_createdAt_idx" ON "AdminAuditLog"("adminUserId", "createdAt");
CREATE INDEX "AdminAuditLog_targetType_targetId_idx" ON "AdminAuditLog"("targetType", "targetId");

-- The log can only grow: the database refuses to edit or delete its rows, even if the app is broken into.
-- (A database owner can still remove old rows on purpose by disabling this trigger, e.g. for a retention policy.)
CREATE OR REPLACE FUNCTION "admin_audit_log_append_only"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AdminAuditLog rows cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AdminAuditLog_append_only"
BEFORE UPDATE OR DELETE ON "AdminAuditLog"
FOR EACH ROW EXECUTE FUNCTION "admin_audit_log_append_only"();

CREATE TRIGGER "AdminAuditLog_no_truncate"
BEFORE TRUNCATE ON "AdminAuditLog"
FOR EACH STATEMENT EXECUTE FUNCTION "admin_audit_log_append_only"();
