import { FormEvent, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SlidersHorizontal, Info } from "lucide-react";
import { getSettings, updateSettings } from "../../api/settings";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { Settings } from "../../types";
import { useAuth } from "../../context/AuthContext";
import { InfoTooltip } from "../ui/InfoTooltip";

export function SettingsPanel() {
  const { user } = useAuth();
  // Editar essas regras é restrito a ADMIN/GESTOR no backend — para OPERADOR, mostramos os
  // valores atuais somente leitura em vez de deixar editar e só então mostrar um erro 403.
  const canEdit = user?.role === "ADMIN" || user?.role === "GESTOR";
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { data } = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const [form, setForm] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      await updateSettings(form);
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
      showToast("Parâmetros de criticidade/SLA atualizados!");
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível salvar. Verifique sua permissão de acesso."));
    } finally {
      setSaving(false);
    }
  }

  if (!form) return null;

  const field = (key: keyof Settings, label: string, hint: string) => (
    <div>
      <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-600 mb-1">
        {label}
        <InfoTooltip text={hint} />
      </label>
      <input
        type="number"
        min={0}
        disabled={!canEdit}
        value={form[key] as number}
        onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}
        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark disabled:bg-gray-50 disabled:text-gray-500"
      />
    </div>
  );

  const recommendationField = (key: keyof Settings, label: string, badgeClass: string, hint: string) => (
    <div>
      <label className="flex items-center gap-2 text-xs font-semibold text-gray-600 mb-1">
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeClass}`}>{label}</span>
        Ação recomendada
        <InfoTooltip text={hint} />
      </label>
      <textarea
        disabled={!canEdit}
        rows={2}
        value={form[key] as string}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark disabled:bg-gray-50 disabled:text-gray-500 resize-none"
      />
    </div>
  );

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
      <h3 className="font-bold text-gray-800 flex items-center gap-2 text-sm sm:text-base">
        <SlidersHorizontal className="w-5 h-5 text-brand-dark" /> Regras de Criticidade e SLA
      </h3>
      <p className="text-xs text-gray-500">
        Pesos e limiares usados para classificar o farol de risco dos condutores e o prazo de SLA de tratativa.
        Antes esses números eram fixos no código — agora são configuráveis aqui. Passe o mouse (ou toque) no
        ícone <Info className="w-3 h-3 inline -mt-0.5" /> de cada campo para entender o que ele faz e o que impacta.
      </p>
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-5">
          {field(
            "slaDays",
            "Prazo de SLA (dias)",
            "Quantos dias a tratativa de um desvio tem para ser concluída, contados a partir da data do evento. Depois disso o desvio aparece como \"SLA Vencido\" no Dashboard e conta contra o KPI \"% Concluídas no Prazo\".",
          )}
          {field(
            "farolWeightBaixa",
            "Peso gravidade Leve",
            "Pontos somados ao total do condutor para cada desvio registrado como Leve. Quanto maior o peso, mais rápido esse tipo de desvio empurra o condutor para os faróis Atenção/Crítico.",
          )}
          {field(
            "farolWeightMedia",
            "Peso gravidade Médio",
            "Pontos somados ao total do condutor para cada desvio registrado como Médio.",
          )}
          {field(
            "farolWeightAlta",
            "Peso gravidade Grave",
            "Pontos somados ao total do condutor para cada desvio registrado como Grave.",
          )}
          {field(
            "farolWeightCritica",
            "Peso gravidade Gravíssimo",
            "Pontos somados ao total do condutor para cada desvio registrado como Gravíssimo — normalmente o maior peso, por ser a gravidade mais severa.",
          )}
          {field(
            "farolAtencaoThreshold",
            "Limiar farol Atenção (pts)",
            "Pontuação mínima acumulada para o condutor ser classificado como \"Atenção\" (ou ter 2+ desvios no total, o que vier primeiro). Afeta quem aparece como condutor de atenção no ranking e no Dashboard.",
          )}
          {field(
            "farolCriticoThreshold",
            "Limiar farol Crítico (pts)",
            "Pontuação mínima para o condutor virar \"Crítico\" (ou ter 2+ desvios Grave/Gravíssimo, ou 4+ desvios no total). Define quem entra na contagem de \"Condutores Críticos\" do Dashboard.",
          )}
        </div>

        <div className="space-y-3 pt-4 border-t border-gray-100">
          <p className="text-xs font-bold text-gray-700 uppercase tracking-wider">
            Ações recomendadas por farol (exibidas na Visão por Condutor)
          </p>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {recommendationField(
              "recommendationCritico",
              "Crítico",
              "bg-red-100 text-red-700",
              "Texto mostrado na Visão por Condutor para quem está no farol Crítico. Não afeta nenhum cálculo — é só a orientação exibida ao gestor.",
            )}
            {recommendationField(
              "recommendationAtencao",
              "Atenção",
              "bg-amber-100 text-amber-800",
              "Texto mostrado na Visão por Condutor para quem está no farol Atenção.",
            )}
            {recommendationField(
              "recommendationNormal",
              "Monitorar",
              "bg-emerald-100 text-emerald-800",
              "Texto mostrado na Visão por Condutor para condutores no farol Normal/Monitorar.",
            )}
          </div>
        </div>

        {canEdit && (
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white disabled:opacity-60">
            {saving ? "Salvando..." : "Salvar Regras"}
          </button>
        )}
      </form>
      {!canEdit && <p className="text-[11px] text-gray-400 italic">Somente leitura — apenas administradores e gestores podem alterar estas regras.</p>}
    </div>
  );
}
