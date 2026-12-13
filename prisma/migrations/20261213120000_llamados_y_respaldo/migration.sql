-- Llamados de atención verbales con constancia (Acuerdo 009 de 2024) y control de lo ya copiado a
-- Google Drive. Solo agrega.
CREATE TYPE "CausalLlamadoAtencion" AS ENUM (
  'ATRASO_MAS_DE_15_DIAS',
  'ENTREGAS_ACUMULADAS'
);

CREATE TABLE "LlamadoAtencion" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "enviadoPorId" TEXT,
  "causal" "CausalLlamadoAtencion" NOT NULL,
  "detalle" TEXT NOT NULL,
  "observacion" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LlamadoAtencion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LlamadoAtencion_userId_idx" ON "LlamadoAtencion"("userId");

ALTER TABLE "LlamadoAtencion"
  ADD CONSTRAINT "LlamadoAtencion_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LlamadoAtencion"
  ADD CONSTRAINT "LlamadoAtencion_enviadoPorId_fkey"
  FOREIGN KEY ("enviadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ArchivoRespaldado" (
  "id" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "driveId" TEXT NOT NULL,
  "ruta" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArchivoRespaldado_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ArchivoRespaldado_url_key" ON "ArchivoRespaldado"("url");
