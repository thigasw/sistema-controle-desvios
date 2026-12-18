-- Remove campos que deixaram de ser coletados pelo sistema: CNH do condutor e Turno do desvio.
ALTER TABLE "drivers" DROP COLUMN "cnh";
ALTER TABLE "deviations" DROP COLUMN "shift";
