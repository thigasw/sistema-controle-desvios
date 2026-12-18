import path from "path";
import { describe, expect, it } from "vitest";
import { computeSla, deviationCode } from "../../src/services/deviationService";
import { computeFarolFromDeviations } from "../../src/services/driverService";
import { replayFarolTimeline } from "../../src/services/farolRules";
import { mapPriority, mapStatus, naturalKey, normalize } from "../../src/services/importService";
import { deviationUploadDir, isAllowedUpload, resolveStoredPath, uploadRoot } from "../../src/middleware/upload";

const day = 86_400_000;
const settings = {
  farolWeightCritica: 10,
  farolWeightAlta: 6,
  farolWeightMedia: 3,
  farolWeightBaixa: 1,
  farolCriticoThreshold: 15,
  farolAtencaoThreshold: 6,
} as Parameters<typeof computeFarolFromDeviations>[1];

describe("computeSla", () => {
  // occurredAt é data de calendário (meia-noite UTC); closedAt é um instante, lido no fuso do servidor.
  const occurredAt = new Date("2026-01-01T00:00:00Z");

  it("conta dias de calendário: fechado às 23h do mesmo dia conta 0 dias", () => {
    const sla = computeSla({ occurredAt, closedAt: new Date(2026, 0, 1, 23, 0), status: "FECHADO" }, 7);
    expect(sla.diffDays).toBe(0);
  });

  it("fechado dentro do prazo está no prazo", () => {
    const sla = computeSla({ occurredAt, closedAt: new Date(2026, 0, 8, 14, 30), status: "FECHADO" }, 7);
    expect(sla).toEqual({ diffDays: 7, onTime: true, overdue: false });
  });

  it("fechado após o prazo está fora do prazo", () => {
    const sla = computeSla({ occurredAt, closedAt: new Date(2026, 0, 9, 9, 0), status: "FECHADO" }, 7);
    expect(sla.onTime).toBe(false);
  });

  it("aberto além do prazo está vencido e sem veredito de prazo", () => {
    const sla = computeSla({ occurredAt: new Date(Date.now() - 10 * day), closedAt: null, status: "ABERTO" }, 7);
    expect(sla.overdue).toBe(true);
    expect(sla.onTime).toBeNull();
  });

  it("nunca devolve dias negativos (data de ocorrência no futuro)", () => {
    const sla = computeSla({ occurredAt: new Date(Date.now() + 3 * day), closedAt: null, status: "ABERTO" }, 7);
    expect(sla.diffDays).toBe(0);
  });
});

describe("deviationCode", () => {
  it("deriva o código do id + ano (nunca de contagem de linhas)", () => {
    expect(deviationCode(14, new Date("2026-05-01T12:00:00"))).toBe("DEV-2026-014");
  });
});

describe("computeFarolFromDeviations", () => {
  it("sem desvios é Normal", () => {
    expect(computeFarolFromDeviations([], settings).farol).toBe("Normal");
  });

  it("2 desvios graves (Alta/Crítica) já é Crítico", () => {
    const r = computeFarolFromDeviations([{ priority: "ALTA" }, { priority: "ALTA" }], settings);
    expect(r.farol).toBe("Crítico");
    expect(r.criticalCount).toBe(2);
  });

  it("pontuação acima do limiar de atenção é Atenção", () => {
    const r = computeFarolFromDeviations([{ priority: "ALTA" }], settings);
    expect(r.points).toBe(6);
    expect(r.farol).toBe("Atenção");
  });

  it("4 ou mais desvios é Crítico mesmo sendo leves", () => {
    const leves = Array.from({ length: 4 }, () => ({ priority: "BAIXA" as const }));
    expect(computeFarolFromDeviations(leves, settings).farol).toBe("Crítico");
  });

  it("tratativa concluída não soma pontos: só os pendentes contam para o farol", () => {
    const r = computeFarolFromDeviations(
      [
        { priority: "ALTA", status: "FECHADO" },
        { priority: "ALTA", status: "FECHADO" },
        { priority: "BAIXA", status: "EM_TRATATIVA" },
      ],
      settings,
    );
    expect(r).toMatchObject({ points: 1, farol: "Normal", pendingCount: 1, total: 3, criticalCount: 2 });
  });

  it("concluir aos poucos desce o farol: Crítico → Atenção → Normal", () => {
    const devs = [
      { priority: "ALTA" as const, status: "ABERTO" as const },
      { priority: "ALTA" as const, status: "ABERTO" as const },
    ];
    expect(computeFarolFromDeviations(devs, settings).farol).toBe("Crítico");
    expect(computeFarolFromDeviations([{ ...devs[0], status: "FECHADO" }, devs[1]], settings).farol).toBe("Atenção");
    expect(computeFarolFromDeviations(devs.map((d) => ({ ...d, status: "FECHADO" as const })), settings).farol).toBe("Normal");
  });
});

describe("replayFarolTimeline (reconstrução do passado)", () => {
  const at = (iso: string) => new Date(iso);

  it("gera um evento a cada mudança, na ordem das datas, com o motivo certo", () => {
    const events = replayFarolTimeline(
      [
        { id: 1, priority: "ALTA", registeredAt: at("2026-01-01T12:00:00Z"), closedAt: at("2026-01-20T12:00:00Z") },
        { id: 2, priority: "ALTA", registeredAt: at("2026-01-10T12:00:00Z"), closedAt: at("2026-01-25T12:00:00Z") },
      ],
      settings,
    );
    expect(events.map((e) => [e.fromFarol, e.toFarol, e.toPoints, e.reason, e.deviationId])).toEqual([
      ["NORMAL", "ATENCAO", 6, "DESVIO_REGISTRADO", 1],
      ["ATENCAO", "CRITICO", 12, "DESVIO_REGISTRADO", 2],
      ["CRITICO", "ATENCAO", 6, "TRATATIVA_CONCLUIDA", 1],
      ["ATENCAO", "NORMAL", 0, "TRATATIVA_CONCLUIDA", 2],
    ]);
  });

  it("conclusão com data anterior ao registro (planilha) não deixa pontos negativos", () => {
    const events = replayFarolTimeline(
      [{ id: 1, priority: "CRITICA", registeredAt: at("2026-03-10T12:00:00Z"), closedAt: at("2026-03-01T00:00:00Z") }],
      settings,
    );
    expect(events.map((e) => e.toPoints)).toEqual([10, 0]);
    expect(events.at(-1)!.toFarol).toBe("NORMAL");
  });
});

describe("importação: mapeamento tolerante de rótulos", () => {
  it.each([
    ["Gravíssimo", "CRITICA"],
    ["crítica", "CRITICA"],
    ["Grave", "ALTA"],
    [" Médio ", "MEDIA"],
    ["Leve", "BAIXA"],
    ["qualquer coisa", "ALTA"],
    [undefined, "ALTA"],
  ])("prioridade %s → %s", (label, expected) => {
    expect(mapPriority(label)).toBe(expected);
  });

  it.each([
    ["Em Tratativa", "EM_TRATATIVA"],
    ["Concluído", "FECHADO"],
    ["???", "ABERTO"],
  ])("status %s → %s", (label, expected) => {
    expect(mapStatus(label)).toBe(expected);
  });

  it("normaliza acentos, caixa e espaços", () => {
    expect(normalize("  JOÃO Ávila ")).toBe("joao avila");
  });

  it("chave natural ignora acento/caixa no nome e no tipo, e caixa na placa", () => {
    expect(naturalKey("João", " abc1d23 ", "Velocidade", "2026-01-01")).toBe(naturalKey("JOAO", "ABC1D23", "velocidade", "2026-01-01"));
  });
});

describe("upload: defesa contra arquivos e caminhos maliciosos", () => {
  it.each(["foto.JPG", "laudo.pdf", "planilha.xlsx", "video.mp4"])("aceita %s", (name) => {
    expect(isAllowedUpload(name)).toBe(true);
  });

  it.each(["pagina.html", "imagem.svg", "script.js", "virus.exe", "sem-extensao", "duplo.pdf.html"])("rejeita %s", (name) => {
    expect(isAllowedUpload(name)).toBe(false);
  });

  it.each(["../../etc", "..", "1/../../x", "abc", "-1", "1.5", ""])("rejeita ID de diretório %j (path traversal)", (id) => {
    expect(() => deviationUploadDir(id)).toThrow();
  });

  it("aceita ID numérico e o diretório fica dentro de uploadRoot", () => {
    expect(path.dirname(deviationUploadDir("42"))).toBe(uploadRoot);
  });

  it("resolveStoredPath bloqueia caminho salvo que escapa de uploadRoot", () => {
    expect(() => resolveStoredPath("../../segredo.txt")).toThrow();
    expect(resolveStoredPath(path.join("42", "a.pdf"))).toBe(path.join(uploadRoot, "42", "a.pdf"));
  });
});
