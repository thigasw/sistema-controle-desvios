-- Condutor desligado: sai da operação, mas o cadastro e todos os desvios continuam no sistema.
ALTER TYPE "DriverStatus" ADD VALUE 'DESLIGADO';

-- Data do desligamento (data de calendário, meia-noite UTC — ver src/utils/calendarDate.ts).
ALTER TABLE "drivers" ADD COLUMN "dismissedAt" TIMESTAMP(3);
