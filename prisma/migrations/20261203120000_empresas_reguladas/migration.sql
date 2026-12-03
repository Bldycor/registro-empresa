-- Empresas reguladas y registro de empresas por el aprendiz (3 dic 2026). Solo aditiva: dos tablas
-- nuevas y cuatro columnas en "Empresa" (las existentes quedan verificadas).
ALTER TABLE "Empresa" ADD COLUMN "verificada" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Empresa" ADD COLUMN "fuenteNombre" TEXT;
ALTER TABLE "Empresa" ADD COLUMN "verificadaEn" TIMESTAMP(3);
ALTER TABLE "Empresa" ADD COLUMN "verificadaPorId" TEXT;
CREATE INDEX "Empresa_verificada_idx" ON "Empresa"("verificada");

CREATE TABLE "EmpresaRegulada" (
    "nitBase" TEXT NOT NULL,
    "razonSocial" TEXT NOT NULL,
    "regional" TEXT,
    "cargadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmpresaRegulada_pkey" PRIMARY KEY ("nitBase")
);

CREATE TABLE "SolicitudEmpresa" (
    "id" TEXT NOT NULL,
    "nit" TEXT NOT NULL,
    "aprendizId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SolicitudEmpresa_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SolicitudEmpresa_nit_aprendizId_key" ON "SolicitudEmpresa"("nit", "aprendizId");
ALTER TABLE "SolicitudEmpresa" ADD CONSTRAINT "SolicitudEmpresa_aprendizId_fkey" FOREIGN KEY ("aprendizId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
