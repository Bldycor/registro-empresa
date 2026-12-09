-- CreateTable
CREATE TABLE "FirmaAval" (
    "id" TEXT NOT NULL,
    "momento" INTEGER NOT NULL,
    "concertacionId" TEXT,
    "evaluacionId" TEXT,
    "aprendizId" TEXT NOT NULL,
    "firmanteId" TEXT NOT NULL,
    "firmanteNombre" TEXT NOT NULL,
    "firmanteCedula" TEXT NOT NULL,
    "declaracion" TEXT NOT NULL,
    "archivoUrl" TEXT,
    "archivoSha256" TEXT,
    "codigo" TEXT NOT NULL,
    "ip" TEXT,
    "navegador" TEXT,
    "firmadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FirmaAval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FirmaAval_codigo_key" ON "FirmaAval"("codigo");

-- CreateIndex
CREATE INDEX "FirmaAval_concertacionId_idx" ON "FirmaAval"("concertacionId");

-- CreateIndex
CREATE INDEX "FirmaAval_evaluacionId_idx" ON "FirmaAval"("evaluacionId");

-- CreateIndex
CREATE INDEX "FirmaAval_aprendizId_idx" ON "FirmaAval"("aprendizId");
