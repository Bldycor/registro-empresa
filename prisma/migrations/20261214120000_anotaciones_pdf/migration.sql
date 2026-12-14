-- Anotaciones del revisor sobre el PDF de una evidencia, sin modificar el archivo. Solo agrega.
CREATE TYPE "TipoEvidenciaPdf" AS ENUM (
  'ALTERNATIVA',
  'FORMALIZACION',
  'CONCERTACION',
  'BITACORA',
  'EVALUACION',
  'CERTIFICACION'
);

CREATE TABLE "AnotacionPdf" (
  "id" TEXT NOT NULL,
  "evidenciaTipo" "TipoEvidenciaPdf" NOT NULL,
  "evidenciaId" TEXT NOT NULL,
  "archivoUrl" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "autorId" TEXT NOT NULL,
  "autorNombre" TEXT NOT NULL,
  "pagina" INTEGER NOT NULL,
  "x" DOUBLE PRECISION NOT NULL,
  "y" DOUBLE PRECISION NOT NULL,
  "texto" TEXT NOT NULL,
  "publicadaEn" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AnotacionPdf_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AnotacionPdf_evidenciaTipo_evidenciaId_idx" ON "AnotacionPdf"("evidenciaTipo", "evidenciaId");
CREATE INDEX "AnotacionPdf_userId_idx" ON "AnotacionPdf"("userId");

ALTER TABLE "AnotacionPdf"
  ADD CONSTRAINT "AnotacionPdf_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
