-- Personal data is now saved encrypted (names, phone numbers, emails, addresses, customer/admin NIC numbers).
-- Encrypted values are different every time they are saved, so the "unique" checks move to lookup hash columns.
-- The backend encrypts the existing rows and fills the hash columns by itself when it starts
-- (or run `npm run encrypt-personal-data`).

DROP INDEX IF EXISTS "User_email_key";
DROP INDEX IF EXISTS "User_phone_key";
DROP INDEX IF EXISTS "CustomerProfile_nicNumber_key";
DROP INDEX IF EXISTS "AdminProfile_nicNumber_key";

ALTER TABLE "User"
ADD COLUMN "emailHash" TEXT,
ADD COLUMN "phoneHash" TEXT;

ALTER TABLE "CustomerProfile" ADD COLUMN "nicNumberHash" TEXT;
ALTER TABLE "AdminProfile" ADD COLUMN "nicNumberHash" TEXT;

CREATE UNIQUE INDEX "User_emailHash_key" ON "User"("emailHash");
CREATE UNIQUE INDEX "User_phoneHash_key" ON "User"("phoneHash");
CREATE UNIQUE INDEX "CustomerProfile_nicNumberHash_key" ON "CustomerProfile"("nicNumberHash");
CREATE UNIQUE INDEX "AdminProfile_nicNumberHash_key" ON "AdminProfile"("nicNumberHash");
