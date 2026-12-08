-- Admin roles: each admin only sees what their job needs.
CREATE TYPE "AdminRole" AS ENUM ('FULL_ACCESS', 'SELLER_REVIEWER', 'SUPPORT', 'CONTENT_EDITOR');

-- Admins that already exist keep full access, so nobody is locked out. The primary admin can then narrow them.
ALTER TABLE "AdminProfile" ADD COLUMN "adminRole" "AdminRole" NOT NULL DEFAULT 'FULL_ACCESS';
-- New admins start with the smallest common role
ALTER TABLE "AdminProfile" ALTER COLUMN "adminRole" SET DEFAULT 'SELLER_REVIEWER';
