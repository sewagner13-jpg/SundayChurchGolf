-- CreateTable
CREATE TABLE "PuttingContest" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SETUP',
    "lockCode" TEXT NOT NULL,
    "tripKey" TEXT,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PuttingContest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PuttingContest_tripKey_idx" ON "PuttingContest"("tripKey");
