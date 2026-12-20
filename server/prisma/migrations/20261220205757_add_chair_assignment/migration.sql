-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'ADMIN';
ALTER TYPE "Role" ADD VALUE 'STAFF';

-- AlterTable
ALTER TABLE "QueueItem" ADD COLUMN     "chairNo" INTEGER;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "chairNo" INTEGER,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true;
