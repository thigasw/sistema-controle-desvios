import { DeviationStatus, FarolLevel, FarolReason, Priority, Settings } from "@prisma/client";

// Regras PURAS do farol (sem banco): usadas no cálculo ao vivo, no registro do histórico e na
// reconstrução do passado. Ficam num módulo próprio para os três usarem exatamente a mesma conta.

export type Farol = "Crítico" | "Atenção" | "Normal";
export type FarolSettings = Pick<
  Settings,
  "farolWeightCritica" | "farolWeightAlta" | "farolWeightMedia" | "farolWeightBaixa" | "farolCriticoThreshold" | "farolAtencaoThreshold"
>;

export const FAROL_TO_LEVEL: Record<Farol, FarolLevel> = { Normal: "NORMAL", Atenção: "ATENCAO", Crítico: "CRITICO" };

const isPending = (d: { status?: DeviationStatus }) => d.status !== "FECHADO";

// Pontos e farol vêm só dos desvios PENDENTES (Aberto / Em Tratativa): concluir a tratativa retira
// os pontos daquele desvio, e o condutor desce de Crítico → Atenção → Normal conforme conclui.
// Reabrir um desvio devolve os pontos. `total` e `criticalCount` continuam contando todos os
// desvios (histórico), para os cards de "Desvios" e "Críticos".
export function computeFarolFromDeviations(deviations: { priority: Priority; status?: DeviationStatus }[], settings: FarolSettings) {
  const weights: Record<Priority, number> = {
    CRITICA: settings.farolWeightCritica,
    ALTA: settings.farolWeightAlta,
    MEDIA: settings.farolWeightMedia,
    BAIXA: settings.farolWeightBaixa,
  };
  const isSerious = (d: { priority: Priority }) => d.priority === "CRITICA" || d.priority === "ALTA";

  const pending = deviations.filter(isPending);
  const points = pending.reduce((acc, d) => acc + (weights[d.priority] ?? 0), 0);
  const pendingCount = pending.length;
  const pendingSerious = pending.filter(isSerious).length;

  let farol: Farol = "Normal";
  if (points >= settings.farolCriticoThreshold || pendingSerious >= 2 || pendingCount >= 4) {
    farol = "Crítico";
  } else if (points >= settings.farolAtencaoThreshold || pendingCount >= 2) {
    farol = "Atenção";
  }

  return {
    points,
    farol,
    pendingCount,
    total: deviations.length,
    criticalCount: deviations.filter(isSerious).length,
  };
}

export interface TimelineDeviation {
  id: number;
  priority: Priority;
  registeredAt: Date; // quando os pontos entraram
  closedAt: Date | null; // quando os pontos saíram (tratativa concluída)
}

export interface TimelineEvent {
  occurredAt: Date;
  fromFarol: FarolLevel;
  toFarol: FarolLevel;
  fromPoints: number;
  toPoints: number;
  pendingCount: number;
  reason: FarolReason;
  deviationId: number;
}

// Reconstrói a evolução do farol de UM condutor a partir das datas dos desvios: cada registro soma
// pontos, cada conclusão retira. Gera um evento sempre que os pontos ou o farol mudam.
// Usa os pesos/limiares ATUAIS (o sistema não guardava os antigos).
export function replayFarolTimeline(deviations: TimelineDeviation[], settings: FarolSettings): TimelineEvent[] {
  type Step = { at: Date; kind: "open" | "close"; dev: TimelineDeviation };
  const steps: Step[] = [];
  for (const dev of deviations) {
    steps.push({ at: dev.registeredAt, kind: "open", dev });
    if (dev.closedAt) {
      // Conclusão nunca antes do registro (planilhas importadas trazem as duas datas iguais).
      const at = dev.closedAt < dev.registeredAt ? dev.registeredAt : dev.closedAt;
      steps.push({ at, kind: "close", dev });
    }
  }
  // Ordem cronológica; no mesmo instante, registro antes de conclusão (e por id, para ser estável).
  steps.sort((a, b) => a.at.getTime() - b.at.getTime() || (a.kind === b.kind ? a.dev.id - b.dev.id : a.kind === "open" ? -1 : 1));

  const pending = new Map<number, { priority: Priority }>();
  let previous = { farol: "NORMAL" as FarolLevel, points: 0 };
  const events: TimelineEvent[] = [];
  for (const step of steps) {
    if (step.kind === "open") pending.set(step.dev.id, { priority: step.dev.priority });
    else pending.delete(step.dev.id);

    const now = computeFarolFromDeviations([...pending.values()], settings);
    const level = FAROL_TO_LEVEL[now.farol];
    if (level === previous.farol && now.points === previous.points) continue;
    events.push({
      occurredAt: step.at,
      fromFarol: previous.farol,
      toFarol: level,
      fromPoints: previous.points,
      toPoints: now.points,
      pendingCount: now.pendingCount,
      reason: step.kind === "open" ? "DESVIO_REGISTRADO" : "TRATATIVA_CONCLUIDA",
      deviationId: step.dev.id,
    });
    previous = { farol: level, points: now.points };
  }
  return events;
}
