-- Language for SMS order updates (si, ta or en)
ALTER TABLE "Order" ADD COLUMN     "language" TEXT NOT NULL DEFAULT 'si';
