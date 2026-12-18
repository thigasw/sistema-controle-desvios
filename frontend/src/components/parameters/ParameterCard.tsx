import { FormEvent, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useParametersList } from "../../hooks/useParametersList";
import { createParameter, removeParameter, updateTypeDefaultPriority, ParameterCategory } from "../../api/parameters";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { useConfirm } from "../../hooks/useConfirm";
import { useAuth } from "../../context/AuthContext";
import { Priority } from "../../types";
import { PRIORITY_LABEL } from "../../utils/labels";
import { InfoTooltip } from "../ui/InfoTooltip";

const PRIORITY_OPTIONS = (Object.entries(PRIORITY_LABEL) as [Priority, string][]);

export function ParameterCard({ category, title, icon }: { category: ParameterCategory; title: string; icon: React.ReactNode }) {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { confirm, dialog } = useConfirm();
  const { data: items = [] } = useParametersList(category);
  const { user } = useAuth();
  // Remover parâmetro é restrito a ADMIN/GESTOR no backend — escondemos o botão para quem não
  // tem permissão em vez de deixar clicar e só então mostrar um erro 403.
  const canRemove = user?.role === "ADMIN" || user?.role === "GESTOR";
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    try {
      await createParameter(category, value.trim());
      await queryClient.invalidateQueries({ queryKey: ["parameters", category] });
      showToast("Parâmetro adicionado com sucesso!");
      setValue("");
      setAdding(false);
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível adicionar este parâmetro."));
    }
  }

  async function handleRemove(id: string) {
    const ok = await confirm("Deseja realmente remover este parâmetro?");
    if (!ok) return;
    try {
      await removeParameter(category, id);
      await queryClient.invalidateQueries({ queryKey: ["parameters", category] });
      showToast("Parâmetro removido.");
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível remover este parâmetro."));
    }
  }

  async function handlePriorityChange(id: string, value: string) {
    try {
      await updateTypeDefaultPriority(id, (value || null) as Priority | null);
      await queryClient.invalidateQueries({ queryKey: ["parameters", category] });
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível salvar a gravidade padrão."));
    }
  }

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-gray-800 flex items-center gap-2 text-sm sm:text-base">{icon} {title}</h3>
        <button onClick={() => setAdding((v) => !v)} className="bg-brand-light text-brand-dark hover:bg-brand-lime hover:text-brand-darker px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /> Adicionar
        </button>
      </div>

      {adding && (
        <form onSubmit={handleAdd} className="flex gap-2">
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} className="flex-1 px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" placeholder="Novo item..." />
          <button type="submit" className="px-3 py-2 bg-brand-dark text-white rounded-xl text-xs font-bold">Salvar</button>
        </form>
      )}

      {category === "types" ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-gray-400 uppercase tracking-wider px-1">
            Gravidade padrão
            <InfoTooltip text="Quando definida, selecionar este tipo no cadastro de desvio já preenche a Gravidade e sugere a Medida/Tratativa automaticamente, com base no escalonamento configurado em Regras de SLA/Farol. Deixe em 'Não definida' para continuar escolhendo manualmente." />
          </div>
          {items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm">
              <span className="font-medium text-gray-700 min-w-0 break-words" title={item.name}>{item.name}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  disabled={!canRemove}
                  value={item.defaultPriority ?? ""}
                  onChange={(e) => handlePriorityChange(item.id, e.target.value)}
                  className="px-2 py-1 border border-gray-200 rounded-lg text-xs font-semibold text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-brand-dark disabled:bg-gray-100 disabled:text-gray-400"
                >
                  <option value="">Não definida</option>
                  {PRIORITY_OPTIONS.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                {canRemove && (
                  <button onClick={() => handleRemove(item.id)} className="text-gray-400 hover:text-red-600 p-0.5 rounded transition"><X className="w-3.5 h-3.5" /></button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 pt-1">
          {items.map((item) => (
            <div key={item.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium text-gray-700">
              <span>{item.name}</span>
              {canRemove && (
                <button onClick={() => handleRemove(item.id)} className="text-gray-400 hover:text-red-600 p-0.5 rounded transition"><X className="w-3.5 h-3.5" /></button>
              )}
            </div>
          ))}
        </div>
      )}
      {dialog}
    </div>
  );
}
