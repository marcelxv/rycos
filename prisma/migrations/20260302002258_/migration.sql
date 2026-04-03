-- CreateEnum
CREATE TYPE "nf_validator"."ValidationInputType" AS ENUM ('NFE_XML', 'SCAN');

-- CreateEnum
CREATE TYPE "nf_validator"."ValidationStatus" AS ENUM ('QUEUED', 'PROCESSING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "nf_validator"."ValidationVerdict" AS ENUM ('VALID', 'NOT_VALID', 'INCONCLUSIVE');

-- CreateTable
CREATE TABLE "nf_validator"."User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "cpfCnpj" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nf_validator"."File" (
    "id" UUID NOT NULL,
    "storageUri" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "File_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nf_validator"."Validation" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "fileId" UUID NOT NULL,
    "inputType" "nf_validator"."ValidationInputType" NOT NULL,
    "status" "nf_validator"."ValidationStatus" NOT NULL,
    "verdict" "nf_validator"."ValidationVerdict",
    "extractedJson" JSONB,
    "reasonsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Validation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "nf_validator"."User"("email");

-- CreateIndex
CREATE INDEX "Validation_userId_createdAt_idx" ON "nf_validator"."Validation"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Validation_status_createdAt_idx" ON "nf_validator"."Validation"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "nf_validator"."Validation" ADD CONSTRAINT "Validation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "nf_validator"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nf_validator"."Validation" ADD CONSTRAINT "Validation_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "nf_validator"."File"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
