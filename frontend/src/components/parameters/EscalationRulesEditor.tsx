import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, GitBranch } from "lucide-react";
import { listEscalationRules, saveEscalationRules } from "../../api/escalation";
import { useParametersList } from "../../hooks/useParametersList";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { Priority } from "../../types";
import { PRIORITY_LABEL } from "../../utils/labels";

const PRIORITIES: Priority[] = ["CRITICA", "ALTA", "MEDIA", "BAIXA"]; // mais grave primeiro
const PRIORITY_BADGE: Record<Priority, string> = {
  CRITICA: "bg-red-100 text-red-700",
  ALTA: "bg-orange-100 text-orange-700",
  MEDIA: "bg-amber-100 text-amber-800",
  BAIXA: "bg-blue-100 text-blue-700",
};

function ordinalLabel(n: number) {
  return `${n}ª ocorrência`;
}

export function EscalationRulesEditor({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { data: rules } = useQuery({ queryKey: ["escalation-rules"], queryFn: listEscalationRules });
  const actions = useParametersList("actions");
  const [ladders, setLadders] = useState<Record<Priority, string[]> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!rules) return;
    const byPriority: Record<Priority, Map<number, string>> = {
      BAIXA: new Map(), MEDIA: new Map(), ALTA: new Map(), CRITICA: new Map(),
    };
    rules.forEach((r) => byPriority[r.priority].set(r.ordinal, r.actionId));
    const grouped = {} as Record<Priority, string[]>;
    (Object.keys(byPriority) as Priority[]).forEach((p) => {
      const max = Math.max(0, ...byPriority[p].keys());
      grouped[p] = Array.from({ length: max }, (_, i) => byPriority[p].get(i + 1) ?? "");
    });
    setLadders(grouped);
  }, [rules]);

  if (!ladders) return null;

  function addRung(priority: Priority) {
    setLadders((prev) => prev && { ...prev, [priority]: [...prev[priority], ""] });
  }

  function removeRung(priority: Priority, index: number) {
    setLadders((prev) => prev && { ...prev, [priority]: prev[priority].filter((_, i) => i !== index) });
  }

  function updateRung(priority: Priority, index: number, actionId: string) {
    setLadders((prev) => {
      if (!prev) return prev;
      const next = [...prev[priority]];
      next[index] = actionId;
      return { ...prev, [priority]: next };
    });
  }

  async function handleSave() {
    if (!ladders) return;
    setSaving(true);
    try {
      // Níveis sem medida selecionada são descartados em vez de bloquear o salvamento —
      // o admin pode estar no meio de montar a escada e salvar os níveis já prontos.
      const payload = (Object.keys(ladders) as Priority[]).flatMap((priority) =>
        ladders[priority]
          .map((actionId, idx) => ({ priority, ordinal: idx + 1, actionId }))
          .filter((rule) => rule.actionId),
      );
      await saveEscalationRules(payload);
      await queryClient.invalidateQueries({ queryKey: ["escalation-rules"] });
      showToast("Escalonamento de medidas atualizado!");
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível salvar o escalonamento."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
      <h3 className="font-bold text-gray-800 flex items-center gap-2 text-sm sm:text-base">
        <GitBranch className="w-5 h-5 text-brand-dark" /> Escalonamento de Medidas por Gravidade
      </h3>
      <p className="text-xs text-gray-500">
        Define qual Medida/Tratativa é sugerida automaticamente na 1ª, 2ª, 3ª... ocorrência de cada gravidade no
        histórico do condutor. Só se aplica a tipos de desvio com Gravidade padrão definida (em Parâmetros → Tipos
        de Desvio). Depois do último nível configurado, a sugestão repete a medida mais severa.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {PRIORITIES.map((priority) => (
          <div key={priority} className="border border-gray-200 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${PRIORITY_BADGE[priority]}`}>{PRIORITY_LABEL[priority]}</span>
              {canEdit && (
                <button type="button" onClick={() => addRung(priority)} className="text-xs font-bold text-brand-dark hover:underline flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Adicionar nível
                </button>
              )}
            </div>
            {ladders[priority].length === 0 && (
              <p className="text-xs text-gray-400 italic">Nenhum nível configurado — a Medida continua sendo escolhida manualmente.</p>
            )}
            <div className="space-y-2">
              {ladders[priority].map((actionId, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-16 sm:w-20 shrink-0 text-[11px] font-bold text-gray-500">{ordinalLabel(idx + 1)}</span>
                  <select
                    disabled={!canEdit}
                    value={actionId}
                    onChange={(e) => updateRung(priority, idx, e.target.value)}
                    className="flex-1 min-w-0 w-full px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-dark disabled:bg-gray-50"
                  >
                    <option value="">Selecione a medida...</option>
                    {actions.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                  {canEdit && (
                    <button type="button" onClick={() => removeRung(priority, idx)} className="p-1.5 text-gray-400 hover:text-red-600 shrink-0"><Trash2 className="w-3.5 h-3.5" /></button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {canEdit && (
        <button type="button" onClick={handleSave} disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white disabled:opacity-60">
          {saving ? "Salvando..." : "Salvar Escalonamento"}
        </button>
      )}
      {!canEdit && <p className="text-[11px] text-gray-400 italic">Somente leitura — apenas administradores e gestores podem alterar este escalonamento.</p>}
    </div>
  );
}
