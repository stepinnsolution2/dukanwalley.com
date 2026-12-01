-- CreateEnum
CREATE TYPE "DarziWearer" AS ENUM ('MAN', 'BOY');

-- CreateEnum
CREATE TYPE "TailoringStatus" AS ENUM ('MEASUREMENT_CHECK', 'CUTTING', 'STITCHING', 'QUALITY_CHECK', 'READY');

-- AlterTable
ALTER TABLE "CartItem" ADD COLUMN     "customDesignId" TEXT;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "customDesignId" TEXT,
ADD COLUMN     "customSpec" JSONB,
ADD COLUMN     "tailoringStatus" "TailoringStatus";

-- CreateTable
CREATE TABLE "Stitcher" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "city" TEXT,
    "phone" TEXT,
    "stitchingPrice" DECIMAL(12,2) NOT NULL,
    "boyStitchingPrice" DECIMAL(12,2),
    "deliveryDays" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Stitcher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Fabric" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "fabricType" TEXT NOT NULL,
    "quality" TEXT NOT NULL DEFAULT 'Standard',
    "season" TEXT NOT NULL DEFAULT 'All season',
    "pattern" TEXT NOT NULL DEFAULT 'plain',
    "isPremium" BOOLEAN NOT NULL DEFAULT false,
    "imageUrl" TEXT,
    "textureUrl" TEXT,
    "colors" JSONB NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "boyPrice" DECIMAL(12,2),
    "isSample" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Fabric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DarziOption" (
    "id" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "price" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DarziOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeasurementProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "wearer" "DarziWearer" NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'in',
    "values" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeasurementProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomDesign" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "sessionId" TEXT,
    "wearer" "DarziWearer" NOT NULL,
    "fabricId" TEXT NOT NULL,
    "colorName" TEXT NOT NULL,
    "colorHex" TEXT NOT NULL,
    "stitcherId" TEXT,
    "options" JSONB NOT NULL,
    "measurements" JSONB NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'in',
    "notes" TEXT,
    "photoKey" TEXT,
    "photoConsentAt" TIMESTAMP(3),
    "photoDeletedAt" TIMESTAMP(3),
    "previewKey" TEXT,
    "price" DECIMAL(12,2) NOT NULL,
    "priceBreakdown" JSONB NOT NULL,
    "stitchingDays" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomDesign_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DarziOption_group_key_key" ON "DarziOption"("group", "key");

-- CreateIndex
CREATE INDEX "MeasurementProfile_userId_idx" ON "MeasurementProfile"("userId");

-- CreateIndex
CREATE INDEX "CustomDesign_userId_idx" ON "CustomDesign"("userId");

-- CreateIndex
CREATE INDEX "CustomDesign_sessionId_idx" ON "CustomDesign"("sessionId");

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_customDesignId_fkey" FOREIGN KEY ("customDesignId") REFERENCES "CustomDesign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_customDesignId_fkey" FOREIGN KEY ("customDesignId") REFERENCES "CustomDesign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeasurementProfile" ADD CONSTRAINT "MeasurementProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomDesign" ADD CONSTRAINT "CustomDesign_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomDesign" ADD CONSTRAINT "CustomDesign_fabricId_fkey" FOREIGN KEY ("fabricId") REFERENCES "Fabric"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomDesign" ADD CONSTRAINT "CustomDesign_stitcherId_fkey" FOREIGN KEY ("stitcherId") REFERENCES "Stitcher"("id") ON DELETE SET NULL ON UPDATE CASCADE;
