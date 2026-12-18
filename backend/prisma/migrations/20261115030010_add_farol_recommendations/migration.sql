-- Textos de "ação recomendada" por farol (Crítico/Atenção/Normal), antes fixos no frontend.
ALTER TABLE "Settings" ADD COLUMN "recommendationCritico" TEXT NOT NULL DEFAULT 'Afastar para reciclagem imediata em direção defensiva, entrevista formal com gestor e avaliar medida disciplinar.';
ALTER TABLE "Settings" ADD COLUMN "recommendationAtencao" TEXT NOT NULL DEFAULT 'Realizar diálogo de segurança (DSS) individual, acompanhamento em rota e monitorar telemetria por 30 dias.';
ALTER TABLE "Settings" ADD COLUMN "recommendationNormal" TEXT NOT NULL DEFAULT 'Condutor dentro dos parâmetros esperados. Manter acompanhamento preventivo de rotina.';
