-- Copia sellada y verificación pública de la firma electrónica de aval (9 dic 2026). Solo aditiva.
ALTER TABLE "FirmaAval" ADD COLUMN "selladoSha256" TEXT;

CREATE INDEX "FirmaAval_archivoSha256_idx" ON "FirmaAval"("archivoSha256");
CREATE INDEX "FirmaAval_selladoSha256_idx" ON "FirmaAval"("selladoSha256");
