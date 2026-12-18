// Lista padrão usada tanto pelo seed inicial (prisma/seed.ts) quanto pelo endpoint de
// "Restaurar Parâmetros Padrão" (adminService.ts) — mantida num único lugar para não desalinhar.
export const DEFAULT_DEPARTMENTS = [
  "Contrato Mineração Norte",
  "Contrato Siderurgia Sul",
  "Contrato Celulose Leste",
  "Logística Dedicada",
  "Fretamento & Passageiros",
  "Movimentação Interna",
];

export const DEFAULT_TYPES = [
  "Excesso de Velocidade",
  "Uso de Celular ao Volante",
  "Fadiga / Sonolência",
  "Falta de Cinto de Segurança",
  "Frenagem / Curva Brusca",
  "Falha de Checklist / Inspeção",
  "Estacionamento Irregular",
];

export const DEFAULT_ACTIONS = [
  "Feedback Orientativo",
  "Advertência Verbal",
  "Advertência Escrita",
  "Reciclagem Direção Defensiva",
  "Suspensão Disciplinar",
  "Acompanhamento em Rota",
];
