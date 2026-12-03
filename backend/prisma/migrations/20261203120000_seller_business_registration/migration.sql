-- Sellers upload a Business Registration (BR) certificate (photo or PDF) when they register.
-- It is stored encrypted, next to the NIC images.
ALTER TABLE "SellerIdentityDocuments"
ADD COLUMN "businessRegistration" BYTEA,
ADD COLUMN "businessRegistrationType" TEXT,
ADD COLUMN "businessRegistrationName" TEXT,
ADD COLUMN "businessRegistrationAt" TIMESTAMP(3);
