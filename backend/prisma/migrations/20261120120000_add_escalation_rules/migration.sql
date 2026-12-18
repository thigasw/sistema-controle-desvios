-- AlterTable
ALTER TABLE "deviation_types" ADD COLUMN "defaultPriority" "Priority";

-- CreateTable
CREATE TABLE "escalation_rules" (
    "id" TEXT NOT NULL,
    "priority" "Priority" NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "actionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "escalation_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "escalation_rules_priority_ordinal_key" ON "escalation_rules"("priority", "ordinal");

-- AddForeignKey
ALTER TABLE "escalation_rules" ADD CONSTRAINT "escalation_rules_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "action_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed: exemplo (Fadiga = Gravíssimo) + escada padrão para Gravíssimo e Leve.
-- Usa SELECT por nome em vez de IDs fixos, então se algum nome não existir mais a linha
-- correspondente simplesmente não é inserida (sem erro) — o admin completa pela tela depois.
UPDATE "deviation_types" SET "defaultPriority" = 'CRITICA' WHERE "name" = 'Fadiga / Sonolência';

INSERT INTO "escalation_rules" ("id", "priority", "ordinal", "actionId", "updatedAt")
SELECT 'escrule_critica_1', 'CRITICA'::"Priority", 1, id, CURRENT_TIMESTAMP FROM "action_types" WHERE name = 'Advertência Verbal'
UNION ALL
SELECT 'escrule_critica_2', 'CRITICA'::"Priority", 2, id, CURRENT_TIMESTAMP FROM "action_types" WHERE name = 'Advertência Escrita'
UNION ALL
SELECT 'escrule_critica_3', 'CRITICA'::"Priority", 3, id, CURRENT_TIMESTAMP FROM "action_types" WHERE name = 'Suspensão Disciplinar'
UNION ALL
SELECT 'escrule_baixa_1', 'BAIXA'::"Priority", 1, id, CURRENT_TIMESTAMP FROM "action_types" WHERE name = 'Feedback Orientativo'
UNION ALL
SELECT 'escrule_baixa_2', 'BAIXA'::"Priority", 2, id, CURRENT_TIMESTAMP FROM "action_types" WHERE name = 'Advertência Verbal'
UNION ALL
SELECT 'escrule_baixa_3', 'BAIXA'::"Priority", 3, id, CURRENT_TIMESTAMP FROM "action_types" WHERE name = 'Advertência Escrita';
