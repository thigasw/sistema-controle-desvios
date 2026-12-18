-- Histórico de pontuação/farol dos condutores (base da tela de reincidência de farol).
-- Os eventos dos condutores que já existem são reconstruídos pelo backend na primeira subida
-- (ver rebuildFarolHistoryIfEmpty em src/services/farolHistoryService.ts).

-- CreateEnum
CREATE TYPE "FarolLevel" AS ENUM ('NORMAL', 'ATENCAO', 'CRITICO');

-- CreateEnum
CREATE TYPE "FarolReason" AS ENUM ('DESVIO_REGISTRADO', 'TRATATIVA_CONCLUIDA', 'DESVIO_REABERTO', 'DESVIO_ALTERADO', 'DESVIO_EXCLUIDO', 'IMPORTACAO', 'PARAMETROS');

-- CreateTable
CREATE TABLE "driver_farol_events" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "fromFarol" "FarolLevel" NOT NULL,
    "toFarol" "FarolLevel" NOT NULL,
    "fromPoints" INTEGER NOT NULL,
    "toPoints" INTEGER NOT NULL,
    "pendingCount" INTEGER NOT NULL,
    "reason" "FarolReason" NOT NULL,
    "deviationId" INTEGER,
    "userId" TEXT,
    "reconstructed" BOOLEAN NOT NULL DEFAULT false,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_farol_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "driver_farol_events_driverId_occurredAt_idx" ON "driver_farol_events"("driverId", "occurredAt");

-- CreateIndex
CREATE INDEX "driver_farol_events_occurredAt_idx" ON "driver_farol_events"("occurredAt");

-- AddForeignKey
ALTER TABLE "driver_farol_events" ADD CONSTRAINT "driver_farol_events_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

