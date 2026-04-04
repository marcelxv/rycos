-- CreateEnum
CREATE TYPE "public"."PurchaseSourceType" AS ENUM ('IMAGE_UPLOAD', 'CAMERA_CAPTURE', 'QR_URL', 'XML');

-- CreateEnum
CREATE TYPE "public"."PurchaseIngestionStatus" AS ENUM ('QUEUED', 'PROCESSING', 'REVIEW_READY', 'ACCEPTED', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "public"."PurchaseReviewStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "public"."NotificationType" AS ENUM ('PURCHASE_READY', 'PURCHASE_ACCEPTED', 'PURCHASE_REJECTED', 'PURCHASE_FAILED');

-- AlterTable
ALTER TABLE "public"."File" ADD COLUMN     "originalName" TEXT,
ADD COLUMN     "sizeBytes" INTEGER;

-- AlterTable
ALTER TABLE "public"."User" ADD COLUMN     "displayName" TEXT,
ADD COLUMN     "isDemo" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "cpfCnpj" DROP NOT NULL;

-- CreateTable
CREATE TABLE "public"."CanonicalCategory" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "parentId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CanonicalCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."CanonicalProduct" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "categoryId" UUID NOT NULL,
    "aliasesJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CanonicalProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PurchaseIngestion" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "fileId" UUID NOT NULL,
    "validationId" UUID,
    "sourceType" "public"."PurchaseSourceType" NOT NULL,
    "status" "public"."PurchaseIngestionStatus" NOT NULL DEFAULT 'QUEUED',
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseIngestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PurchaseDraft" (
    "id" UUID NOT NULL,
    "ingestionId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "reviewStatus" "public"."PurchaseReviewStatus" NOT NULL DEFAULT 'PENDING',
    "accessKey" TEXT,
    "issuerDocument" TEXT,
    "merchantNameRaw" TEXT,
    "merchantNameNormalized" TEXT,
    "issuedAt" TIMESTAMP(3),
    "totalAmount" DECIMAL(12,2),
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "extractionConfidence" DOUBLE PRECISION,
    "extractedJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "PurchaseDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PurchaseDraftItem" (
    "id" UUID NOT NULL,
    "draftId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "descriptionRaw" TEXT NOT NULL,
    "descriptionNormalized" TEXT,
    "quantity" DECIMAL(12,3),
    "unit" TEXT,
    "unitPrice" DECIMAL(12,4),
    "totalPrice" DECIMAL(12,2),
    "categorySuggested" TEXT,
    "canonicalCategoryId" UUID,
    "canonicalProductId" UUID,
    "aiNotes" TEXT,

    CONSTRAINT "PurchaseDraftItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Purchase" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "draftId" UUID NOT NULL,
    "accessKey" TEXT,
    "issuerDocument" TEXT,
    "merchantName" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Purchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PurchaseItem" (
    "id" UUID NOT NULL,
    "purchaseId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(12,3),
    "unit" TEXT,
    "unitPrice" DECIMAL(12,4),
    "totalPrice" DECIMAL(12,2),
    "category" TEXT,
    "canonicalCategoryId" UUID,
    "canonicalProductId" UUID,

    CONSTRAINT "PurchaseItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "public"."NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CanonicalCategory_slug_key" ON "public"."CanonicalCategory"("slug");

-- CreateIndex
CREATE INDEX "CanonicalCategory_parentId_sortOrder_idx" ON "public"."CanonicalCategory"("parentId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "CanonicalProduct_normalizedName_key" ON "public"."CanonicalProduct"("normalizedName");

-- CreateIndex
CREATE INDEX "CanonicalProduct_categoryId_name_idx" ON "public"."CanonicalProduct"("categoryId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseIngestion_validationId_key" ON "public"."PurchaseIngestion"("validationId");

-- CreateIndex
CREATE INDEX "PurchaseIngestion_userId_createdAt_idx" ON "public"."PurchaseIngestion"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PurchaseIngestion_status_createdAt_idx" ON "public"."PurchaseIngestion"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseDraft_ingestionId_key" ON "public"."PurchaseDraft"("ingestionId");

-- CreateIndex
CREATE INDEX "PurchaseDraft_userId_createdAt_idx" ON "public"."PurchaseDraft"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PurchaseDraft_reviewStatus_createdAt_idx" ON "public"."PurchaseDraft"("reviewStatus", "createdAt");

-- CreateIndex
CREATE INDEX "PurchaseDraft_accessKey_idx" ON "public"."PurchaseDraft"("accessKey");

-- CreateIndex
CREATE INDEX "PurchaseDraftItem_draftId_position_idx" ON "public"."PurchaseDraftItem"("draftId", "position");

-- CreateIndex
CREATE INDEX "PurchaseDraftItem_canonicalCategoryId_idx" ON "public"."PurchaseDraftItem"("canonicalCategoryId");

-- CreateIndex
CREATE INDEX "PurchaseDraftItem_canonicalProductId_idx" ON "public"."PurchaseDraftItem"("canonicalProductId");

-- CreateIndex
CREATE UNIQUE INDEX "Purchase_draftId_key" ON "public"."Purchase"("draftId");

-- CreateIndex
CREATE INDEX "Purchase_userId_issuedAt_idx" ON "public"."Purchase"("userId", "issuedAt");

-- CreateIndex
CREATE INDEX "Purchase_merchantName_idx" ON "public"."Purchase"("merchantName");

-- CreateIndex
CREATE INDEX "Purchase_accessKey_idx" ON "public"."Purchase"("accessKey");

-- CreateIndex
CREATE INDEX "PurchaseItem_purchaseId_position_idx" ON "public"."PurchaseItem"("purchaseId", "position");

-- CreateIndex
CREATE INDEX "PurchaseItem_canonicalCategoryId_idx" ON "public"."PurchaseItem"("canonicalCategoryId");

-- CreateIndex
CREATE INDEX "PurchaseItem_canonicalProductId_idx" ON "public"."PurchaseItem"("canonicalProductId");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "public"."Notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "File_sha256_idx" ON "public"."File"("sha256");

-- AddForeignKey
ALTER TABLE "public"."CanonicalCategory" ADD CONSTRAINT "CanonicalCategory_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "public"."CanonicalCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CanonicalProduct" ADD CONSTRAINT "CanonicalProduct_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "public"."CanonicalCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseIngestion" ADD CONSTRAINT "PurchaseIngestion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseIngestion" ADD CONSTRAINT "PurchaseIngestion_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "public"."File"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseIngestion" ADD CONSTRAINT "PurchaseIngestion_validationId_fkey" FOREIGN KEY ("validationId") REFERENCES "public"."Validation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseDraft" ADD CONSTRAINT "PurchaseDraft_ingestionId_fkey" FOREIGN KEY ("ingestionId") REFERENCES "public"."PurchaseIngestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseDraft" ADD CONSTRAINT "PurchaseDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseDraftItem" ADD CONSTRAINT "PurchaseDraftItem_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "public"."PurchaseDraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseDraftItem" ADD CONSTRAINT "PurchaseDraftItem_canonicalCategoryId_fkey" FOREIGN KEY ("canonicalCategoryId") REFERENCES "public"."CanonicalCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseDraftItem" ADD CONSTRAINT "PurchaseDraftItem_canonicalProductId_fkey" FOREIGN KEY ("canonicalProductId") REFERENCES "public"."CanonicalProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Purchase" ADD CONSTRAINT "Purchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Purchase" ADD CONSTRAINT "Purchase_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "public"."PurchaseDraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseItem" ADD CONSTRAINT "PurchaseItem_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "public"."Purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseItem" ADD CONSTRAINT "PurchaseItem_canonicalCategoryId_fkey" FOREIGN KEY ("canonicalCategoryId") REFERENCES "public"."CanonicalCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PurchaseItem" ADD CONSTRAINT "PurchaseItem_canonicalProductId_fkey" FOREIGN KEY ("canonicalProductId") REFERENCES "public"."CanonicalProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
