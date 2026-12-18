import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Trash2, RotateCcw } from "lucide-react";
import { resetOperationalDataRequest, resetParametersRequest } from "../../api/admin";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { useConfirm } from "../../hooks/useConfirm";

export function DangerZone() {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { confirm, dialog } = useConfirm();
  const [loading, setLoading] = useState<"data" | "params" | null>(null);

  async function handleResetData() {
    const ok = await confirm(
      "Isso vai apagar PERMANENTEMENTE todos os desvios, condutores e anexos cadastrados (inclusive dados reais já importados). Contratos, tipos, ações, usuários e configurações de SLA/farol são mantidos. Esta ação não pode ser desfeita. Deseja continuar?",
    );
    if (!ok) return;
    setLoading("data");
    try {
      const result = await resetOperationalDataRequest();
      await queryClient.invalidateQueries();
      showToast(`Dados limpos: ${result.deviationsRemoved} desvio(s) e ${result.driversRemoved} condutor(es) removidos.`);
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível limpar os dados."));
    } finally {
      setLoading(null);
    }
  }

  async function handleResetParameters() {
    const ok = await confirm(
      "Isso vai apagar todos os Contratos, Tipos de Desvio e Ações cadastrados e restaurar a lista padrão de fábrica. Só funciona se não houver nenhum desvio/condutor no banco (use \"Limpar Dados\" primeiro, se necessário). Deseja continuar?",
    );
    if (!ok) return;
    setLoading("params");
    try {
      await resetParametersRequest();
      await queryClient.invalidateQueries();
      showToast("Parâmetros restaurados para o padrão de fábrica.");
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível restaurar os parâmetros."));
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="bg-red-50/60 border border-red-200 p-5 sm:p-6 rounded-2xl space-y-4">
      <h3 className="font-bold text-red-800 flex items-center gap-2 text-sm sm:text-base">
        <AlertTriangle className="w-5 h-5" /> Zona de Risco — Dados do Sistema
      </h3>
      <p className="text-xs text-red-700/80">
        Ações destrutivas e irreversíveis, exclusivas para administradores. Use com cuidado, especialmente se já houver dados reais cadastrados.
      </p>
      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={handleResetData}
          disabled={loading !== null}
          className="flex-1 justify-center bg-red-600 hover:bg-red-700 text-white font-semibold px-4 py-2.5 rounded-xl text-sm transition flex items-center gap-2 disabled:opacity-60"
        >
          <Trash2 className="w-4 h-4" /> {loading === "data" ? "Limpando..." : "Limpar Dados / Iniciar do Zero"}
        </button>
        <button
          onClick={handleResetParameters}
          disabled={loading !== null}
          className="flex-1 justify-center bg-white hover:bg-red-100 text-red-700 border border-red-300 font-semibold px-4 py-2.5 rounded-xl text-sm transition flex items-center gap-2 disabled:opacity-60"
        >
          <RotateCcw className="w-4 h-4" /> {loading === "params" ? "Restaurando..." : "Restaurar Parâmetros Padrão"}
        </button>
      </div>
      {dialog}
    </div>
  );
}
