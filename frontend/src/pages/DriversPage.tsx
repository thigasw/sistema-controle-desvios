import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, UserPlus, BarChart2, Edit, Trash2, UserX } from "lucide-react";
import { listDrivers, deleteDriver as deleteDriverRequest } from "../api/drivers";
import { useParametersList } from "../hooks/useParametersList";
import { DriverStatusBadge, FarolBadge } from "../components/ui/Badge";
import { Pagination } from "../components/ui/Pagination";
import { DriverFormModal } from "../components/drivers/DriverFormModal";
import { useConfirm } from "../hooks/useConfirm";
import { useToast } from "../context/ToastContext";
import { Driver, DriverStatusFilter } from "../types";

const STATUS_FILTERS: { value: DriverStatusFilter | ""; label: string }[] = [
  { value: "", label: "Todas as situações" },
  { value: "NAO_DESLIGADO", label: "Na empresa (sem desligados)" },
  { value: "DESLIGADO", label: "Desligados" },
  { value: "ATIVO", label: "Ativos" },
  { value: "EM_RECICLAGEM", label: "Em Reciclagem" },
  { value: "AFASTADO", label: "Afastados" },
  { value: "INATIVO", label: "Inativos" },
];
const VALID_FILTERS = new Set(STATUS_FILTERS.map((s) => s.value));

const PAGE_SIZE = 12;

export function DriversPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { confirm, dialog } = useConfirm();

  const [search, setSearch] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  // A situação fica na URL (?situacao=DESLIGADO) para o link poder ser compartilhado/aberto direto.
  const [searchParams, setSearchParams] = useSearchParams();
  const urlStatus = searchParams.get("situacao") ?? "";
  const statusFilter = (VALID_FILTERS.has(urlStatus as DriverStatusFilter) ? urlStatus : "") as DriverStatusFilter | "";
  function setStatusFilter(value: string) {
    setSearchParams(value ? { situacao: value } : {}, { replace: true });
  }
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Driver | null>(null);

  useEffect(() => {
    setPage(1);
  }, [search, departmentId, statusFilter]);

  const departments = useParametersList("departments");
  const { data: result } = useQuery({
    queryKey: ["drivers", { search, departmentId, statusFilter, page }],
    queryFn: () => listDrivers({ search: search || undefined, departmentId: departmentId || undefined, status: statusFilter || undefined, page, pageSize: PAGE_SIZE }),
  });
  const drivers = result?.data ?? [];

  async function handleDelete(id: string) {
    const ok = await confirm("Deseja realmente remover este condutor do cadastro?");
    if (!ok) return;
    await deleteDriverRequest(id);
    await queryClient.invalidateQueries();
    showToast("Condutor removido.");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-gray-800">Cadastro e Histórico de Condutores</h2>
          <p className="text-xs text-gray-500 mt-1">Gerencie a base de motoristas, matrícula e acompanhe o índice individual de desvios.</p>
        </div>
        <button onClick={() => { setEditing(null); setFormOpen(true); }} className="w-full sm:w-auto justify-center bg-brand-dark hover:bg-brand-darker text-white font-semibold px-4 py-2.5 rounded-xl text-sm shadow transition flex items-center gap-2">
          <UserPlus className="w-4 h-4" /> Cadastrar Condutor
        </button>
      </div>

      <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="sm:col-span-2">
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400"><Search className="w-4 h-4" /></span>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou matrícula..." className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          </div>
        </div>
        <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
          <option value="">Todos os Contratos</option>
          {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select aria-label="Filtrar por situação" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark ${statusFilter ? "border-brand-dark font-semibold" : "border-gray-200"}`}>
          {STATUS_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        {drivers.length === 0 && <div className="col-span-full py-12 text-center text-gray-400">Nenhum condutor encontrado.</div>}
        {drivers.map((m) => {
          const dismissed = m.status === "DESLIGADO";
          return (
          <div
            key={m.id}
            className={`rounded-2xl p-5 flex flex-col justify-between transition ${
              dismissed
                ? "bg-gray-100 border-2 border-dashed border-gray-300 hover:border-gray-400"
                : "bg-white shadow-sm border border-gray-100 hover:shadow-md"
            }`}
          >
            <div className={`space-y-3 ${dismissed ? "opacity-75" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className={`font-bold text-base break-words flex items-center gap-1.5 ${dismissed ? "text-gray-600" : "text-gray-900"}`}>
                    {dismissed && <UserX className="w-4 h-4 shrink-0 text-gray-500" aria-hidden />}
                    {m.name}
                  </h3>
                  <p className="text-xs text-gray-500">RE: <span className="font-mono font-semibold">{m.registration}</span></p>
                  {m.status !== "ATIVO" && <DriverStatusBadge status={m.status} dismissedAt={m.dismissedAt} className="mt-1.5" />}
                </div>
                {m.farol && <div className={dismissed ? "grayscale" : ""}><FarolBadge farol={m.farol} /></div>}
              </div>
              <p className={`text-xs font-medium text-gray-700 p-2 rounded-xl ${dismissed ? "bg-white/70" : "bg-gray-50"}`}>{m.department?.name}</p>
              <div className={`grid grid-cols-3 gap-2 text-center py-2 border-y ${dismissed ? "border-gray-300 grayscale" : "border-gray-100"}`}>
                <div><span className="block text-[10px] text-gray-400 uppercase font-bold">Desvios</span><span className="text-sm font-extrabold text-gray-900">{m.total ?? 0}</span></div>
                <div><span className="block text-[10px] text-gray-400 uppercase font-bold">Críticos</span><span className="text-sm font-extrabold text-amber-600">{m.criticalCount ?? 0}</span></div>
                <div><span className="block text-[10px] text-gray-400 uppercase font-bold">Pontos</span><span className="text-sm font-extrabold text-red-600">{m.points ?? 0}</span></div>
              </div>
            </div>
            <div className={`flex items-center justify-between pt-4 mt-2 border-t ${dismissed ? "border-gray-300" : "border-gray-100"}`}>
              <button onClick={() => navigate(`/condutores/${m.id}`)} className="text-xs font-bold text-brand-dark hover:underline flex items-center gap-1"><BarChart2 className="w-4 h-4" /> Ver Histórico</button>
              <div className="flex space-x-1">
                <button onClick={() => { setEditing(m); setFormOpen(true); }} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-600" title="Editar"><Edit className="w-4 h-4" /></button>
                <button onClick={() => handleDelete(m.id)} className="p-1.5 hover:bg-red-50 rounded-lg text-red-600" title="Excluir"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          </div>
          );
        })}
      </div>

      {result && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 px-3">
          <Pagination page={result.page} totalPages={result.totalPages} total={result.total} pageSize={result.pageSize} onPageChange={setPage} />
        </div>
      )}

      <DriverFormModal open={formOpen} onClose={() => setFormOpen(false)} driver={editing} />
      {dialog}
    </div>
  );
}
