import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, FileSpreadsheet, Plus, Eye, Edit3, Trash2, FolderOpen, SlidersHorizontal, ChevronDown } from "lucide-react";
import { listDeviations } from "../api/deviations";
import { deleteDeviation as deleteDeviationRequest } from "../api/deviations";
import { listAllDrivers } from "../api/drivers";
import { useParametersList } from "../hooks/useParametersList";
import { StatusBadge, PriorityBadge } from "../components/ui/Badge";
import { Pagination } from "../components/ui/Pagination";
import { formatDate, PRIORITY_LABEL } from "../utils/labels";
import { Deviation, DeviationStatus, Priority } from "../types";
import { NewDeviationModal } from "../components/deviations/NewDeviationModal";
import { DeviationFormModal } from "../components/deviations/DeviationFormModal";
import { ViewDeviationModal } from "../components/deviations/ViewDeviationModal";
import { ImportSpreadsheetModal } from "../components/deviations/ImportSpreadsheetModal";
import { useConfirm } from "../hooks/useConfirm";
import { useToast } from "../context/ToastContext";

const PAGE_SIZE = 25;

export function DeviationsPage() {
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { confirm, dialog } = useConfirm();

  const [search, setSearch] = useState(params.get("search") ?? "");
  const [departmentId, setDepartmentId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [status, setStatus] = useState<DeviationStatus | "">((params.get("status") as DeviationStatus) ?? "");
  const [priority, setPriority] = useState<Priority | "">("");
  const [typeId, setTypeId] = useState("");
  const [page, setPage] = useState(1);
  // No celular os filtros ficam recolhidos (ocupavam quase uma tela antes da lista); abertos se
  // a página já chega com algum filtro aplicado (ex: link "Ver Pendentes Vencidas" do painel).
  const [filtersOpen, setFiltersOpen] = useState(Boolean(params.get("status")));

  const [newOpen, setNewOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [viewId, setViewId] = useState<number | null>(params.get("open") ? Number(params.get("open")) : null);
  const [editing, setEditing] = useState<Deviation | null>(null);

  // Permite abrir um desvio específico direto por URL (ex: clique em "Últimos Desvios" no Dashboard).
  useEffect(() => {
    const openId = params.get("open");
    if (openId) setViewId(Number(openId));
  }, [params]);

  const departments = useParametersList("departments");
  const types = useParametersList("types");
  const drivers = useQuery({ queryKey: ["drivers", "lite"], queryFn: listAllDrivers });

  const filters = {
    search: search || undefined,
    departmentId: departmentId || undefined,
    driverId: driverId || undefined,
    status: (status || undefined) as DeviationStatus | undefined,
    priority: (priority || undefined) as Priority | undefined,
    typeId: typeId || undefined,
    page,
    pageSize: PAGE_SIZE,
  };

  // Qualquer mudança de filtro deve voltar para a página 1 — senão o usuário pode ficar numa
  // página que não existe mais para o novo filtro (lista vazia sem explicação).
  useEffect(() => {
    setPage(1);
  }, [search, departmentId, driverId, status, priority, typeId]);

  const { data: result, isLoading } = useQuery({
    queryKey: ["deviations", filters],
    queryFn: () => listDeviations(filters),
  });
  const deviations = result?.data ?? [];
  const activeFilters = [departmentId, driverId, status, priority, typeId].filter(Boolean).length;

  async function handleDelete(id: number) {
    const ok = await confirm("Tem certeza que deseja excluir este registro de desvio?");
    if (!ok) return;
    await deleteDeviationRequest(id);
    await queryClient.invalidateQueries();
    showToast("Desvio excluído com sucesso.");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-gray-800">Registro e Tratativa de Desvios</h2>
          <p className="text-xs text-gray-500 mt-1">Controle completo de ocorrências, plano de ação, medidas disciplinares e anexos comprobatórios.</p>
        </div>
        <div className="flex flex-col sm:flex-row w-full sm:w-auto gap-2.5">
          <button onClick={() => setImportOpen(true)} className="w-full sm:w-auto justify-center bg-brand-light hover:bg-brand-lime/30 text-brand-dark border border-brand-dark/20 font-semibold px-4 py-2.5 rounded-xl text-sm transition flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4" /> Importar Planilha
          </button>
          <button onClick={() => setNewOpen(true)} className="w-full sm:w-auto justify-center bg-brand-dark hover:bg-brand-darker text-white font-semibold px-4 py-2.5 rounded-xl text-sm shadow transition flex items-center gap-2">
            <Plus className="w-4 h-4" /> Registrar Desvio
          </button>
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="block text-xs font-medium text-gray-500 mb-1">Buscar</label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400"><Search className="w-4 h-4" /></span>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Título, Condutor, Placa, ID SAP..." className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          </div>
        </div>
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          className="sm:hidden flex items-center justify-between w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4" /> Filtros
            {activeFilters > 0 && <span className="bg-brand-dark text-white text-[11px] rounded-full px-2 py-0.5">{activeFilters}</span>}
          </span>
          <ChevronDown className={`w-4 h-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} />
        </button>
        <div className={`${filtersOpen ? "contents" : "hidden"} sm:contents`}>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Contrato / Setor</label>
          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
            <option value="">Todos os Contratos</option>
            {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Condutor</label>
          <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
            <option value="">Todos os Condutores</option>
            {drivers.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value as DeviationStatus)} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
            <option value="">Todos os Status</option>
            <option value="ABERTO">Aberto</option>
            <option value="EM_TRATATIVA">Em Tratativa</option>
            <option value="FECHADO">Fechado</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Gravidade</label>
          <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
            <option value="">Todas as Gravidades</option>
            <option value="BAIXA">{PRIORITY_LABEL.BAIXA}</option>
            <option value="MEDIA">{PRIORITY_LABEL.MEDIA}</option>
            <option value="ALTA">{PRIORITY_LABEL.ALTA}</option>
            <option value="CRITICA">{PRIORITY_LABEL.CRITICA}</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Tipo de Desvio</label>
          <select value={typeId} onChange={(e) => setTypeId(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
            <option value="">Todos os Tipos</option>
            {types.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        </div>
      </div>

      {!isLoading && deviations.length === 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center text-gray-400 flex flex-col items-center justify-center space-y-3">
          <FolderOpen className="w-12 h-12 stroke-1" />
          <p className="text-sm font-medium">Nenhum desvio encontrado com os filtros atuais.</p>
        </div>
      )}

      {deviations.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {/* Celular e tablet: cartões, para status e ações ficarem sempre à vista (na tabela eles
              ficavam fora da tela, exigindo rolagem horizontal). */}
          <ul className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
            {deviations.map((d) => (
              <li key={d.id} className="border border-gray-200 rounded-xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-xs text-brand-dark">{d.code}</div>
                    <div className="text-[11px] text-gray-500 font-semibold">{formatDate(d.occurredAt)}</div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1">
                    <PriorityBadge priority={d.priority} />
                    <StatusBadge status={d.status} />
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-gray-900 text-sm break-words">{d.driver.name}</div>
                  <div className="text-[11px] text-gray-400 font-mono">{d.plate}{d.frota && ` • ${d.frota}`}{d.sapId && ` • SAP ${d.sapId}`}</div>
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-gray-800 text-xs break-words">{d.type.name}</div>
                  <div className="text-[11px] text-gray-500 break-words">{d.department.name}</div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-gray-100 mt-auto">
                  <span className="text-[11px] font-semibold text-gray-500">{d.files.length} anexo(s)</span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setViewId(d.id)} className="p-2 hover:bg-gray-100 rounded-lg text-gray-700" title="Visualizar" aria-label="Visualizar"><Eye className="w-4 h-4" /></button>
                    <button onClick={() => setEditing(d)} className="p-2 hover:bg-brand-light rounded-lg text-brand-dark" title="Editar" aria-label="Editar"><Edit3 className="w-4 h-4" /></button>
                    <button onClick={() => handleDelete(d.id)} className="p-2 hover:bg-red-50 rounded-lg text-red-600" title="Excluir" aria-label="Excluir"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden lg:block overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/90 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  <th className="py-4 px-4">ID / Ocorrência</th>
                  <th className="py-4 px-4">Condutor / Placa</th>
                  <th className="py-4 px-4">Tipo / Contrato</th>
                  <th className="py-4 px-3">Gravidade</th>
                  <th className="py-4 px-3">Status</th>
                  <th className="py-4 px-3">Data</th>
                  <th className="py-4 px-3 text-center">Anexos</th>
                  <th className="py-4 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {deviations.map((d) => (
                  <tr key={d.id} className="hover:bg-gray-50/80 transition">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-bold text-xs text-brand-dark">{d.code}</div>
                      {d.sapId && <div className="text-[11px] text-gray-400 font-mono">SAP: {d.sapId}</div>}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-gray-900 text-xs sm:text-sm truncate max-w-[180px]">{d.driver.name}</div>
                      <div className="text-[11px] text-gray-400 font-mono">{d.plate}{d.frota && ` • ${d.frota}`}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-gray-900 text-xs sm:text-sm truncate max-w-[180px]">{d.type.name}</div>
                      <div className="text-[11px] text-gray-500 truncate max-w-[180px]">{d.department.name}</div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap"><PriorityBadge priority={d.priority} /></td>
                    <td className="py-3.5 px-3 whitespace-nowrap"><StatusBadge status={d.status} /></td>
                    <td className="py-3.5 px-3 text-xs whitespace-nowrap font-semibold text-gray-800">{formatDate(d.occurredAt)}</td>
                    <td className="py-3.5 px-3 text-center whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 bg-gray-100 px-2.5 py-1 rounded-lg text-xs font-semibold text-gray-700">{d.files.length}</span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end space-x-1 bg-gray-50 p-1 rounded-xl border border-gray-200/60">
                        <button onClick={() => setViewId(d.id)} className="p-1.5 hover:bg-white rounded-lg text-gray-700" title="Visualizar"><Eye className="w-4 h-4" /></button>
                        <button onClick={() => setEditing(d)} className="p-1.5 hover:bg-brand-light rounded-lg text-brand-dark" title="Editar"><Edit3 className="w-4 h-4" /></button>
                        <button onClick={() => handleDelete(d.id)} className="p-1.5 hover:bg-red-50 rounded-lg text-red-600" title="Excluir"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result && (
            <div className="border-t border-gray-100 px-3">
              <Pagination page={result.page} totalPages={result.totalPages} total={result.total} pageSize={result.pageSize} onPageChange={setPage} />
            </div>
          )}
        </div>
      )}

      <NewDeviationModal open={newOpen} onClose={() => setNewOpen(false)} />
      <ImportSpreadsheetModal open={importOpen} onClose={() => setImportOpen(false)} />
      <ViewDeviationModal
        open={viewId !== null}
        deviationId={viewId}
        onClose={() => setViewId(null)}
        onEdit={(dev) => {
          setViewId(null);
          setEditing(dev);
        }}
      />
      {editing && <DeviationFormModal open={Boolean(editing)} onClose={() => setEditing(null)} deviation={editing} />}
      {dialog}
    </div>
  );
}
