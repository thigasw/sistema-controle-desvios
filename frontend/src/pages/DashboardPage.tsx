import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlarmClockOff, Filter, FileSpreadsheet, PlusCircle, BarChart3, TrendingUp, Award, BarChartHorizontal, Truck, History, Pencil } from "lucide-react";
import { EditVehicleFrotaModal } from "../components/dashboard/EditVehicleFrotaModal";
import { getDashboard } from "../api/dashboard";
import { useParametersList } from "../hooks/useParametersList";
import { KpiCard } from "../components/ui/KpiCard";
import { MonthlyEvolutionChart } from "../components/charts/MonthlyEvolutionChart";
import { SlaTrendChart } from "../components/charts/SlaTrendChart";
import { SimpleDoughnut } from "../components/charts/SimpleDoughnut";
import { SimpleBar } from "../components/charts/SimpleBar";
import { DriverStatusBadge, FarolBadge, StatusBadge } from "../components/ui/Badge";
import { formatDate, formatPercent, PRIORITY_LABEL } from "../utils/labels";
import { Priority } from "../types";
import { NewDeviationModal } from "../components/deviations/NewDeviationModal";
import { ImportSpreadsheetModal } from "../components/deviations/ImportSpreadsheetModal";

// Deriva as opções do mesmo PRIORITY_LABEL usado nos badges — evita manter o rótulo de cada
// gravidade duplicado em cada tela que tem um <select> de Gravidade.
const PRIORITY_OPTIONS = (Object.entries(PRIORITY_LABEL) as [Priority, string][]).map(([value, label]) => ({ value, label }));

export function DashboardPage() {
  const navigate = useNavigate();
  const [departmentId, setDepartmentId] = useState("");
  const [priority, setPriority] = useState<Priority | "">("");
  const [typeId, setTypeId] = useState("");
  const [dateStart, setDateStart] = useState("");
  const [dateEnd, setDateEnd] = useState("");
  const [newDeviationOpen, setNewDeviationOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<{ plate: string; frota?: string | null } | null>(null);

  const departments = useParametersList("departments");
  const types = useParametersList("types");

  const filters = { departmentId: departmentId || undefined, priority: (priority || undefined) as Priority | undefined, typeId: typeId || undefined, dateStart: dateStart || undefined, dateEnd: dateEnd || undefined };

  const { data, isLoading } = useQuery({
    queryKey: ["dashboard", filters],
    queryFn: () => getDashboard(filters),
  });

  function resetFilters() {
    setDepartmentId("");
    setPriority("");
    setTypeId("");
    setDateStart("");
    setDateEnd("");
  }

  if (isLoading || !data) {
    return <div className="text-center py-20 text-gray-400 text-sm">Carregando painel...</div>;
  }

  const scopeLabel = departments.data?.find((d) => d.id === departmentId)?.name ?? "Todos os Contratos";

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-brand-dark to-[#3b4a1b] rounded-2xl p-5 sm:p-7 text-white shadow-lg flex flex-col lg:flex-row justify-between items-start lg:items-center gap-5 border-b-4 border-brand-lime">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-brand-lime text-brand-darker text-[11px] font-extrabold px-3 py-0.5 rounded-full uppercase tracking-wider">CCO - Centro de Controle Operacional</span>
            <span className="text-xs text-gray-200 font-medium">
              {scopeLabel} • {data.scope.totalInFilter} de {data.scope.totalInSystem} registros no filtro
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight">Desvios de Segurança na Condução</h2>
          <p className="text-gray-300 text-xs sm:text-sm max-w-2xl">
            Painel gerencial de evolução mensal, SLA de tratativas ({data.kpis.slaDays} dias), reincidência por condutor e criticidade operacional.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto">
          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full sm:w-48 bg-brand-darker/80 border border-white/20 text-white text-xs sm:text-sm rounded-xl px-3 py-2.5 focus:outline-none focus:border-brand-lime">
            <option value="">Todos os Contratos</option>
            {departments.data?.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <button onClick={() => setImportOpen(true)} className="w-full sm:w-auto justify-center bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold px-3.5 py-2.5 rounded-xl text-xs sm:text-sm shadow-sm transition flex items-center gap-2 whitespace-nowrap">
            <FileSpreadsheet className="w-4 h-4 text-brand-lime" /> Importar Planilha
          </button>
          <button onClick={() => setNewDeviationOpen(true)} className="w-full sm:w-auto justify-center bg-brand-lime hover:bg-brand-limeHover text-brand-darker font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm shadow-md transition flex items-center gap-2 whitespace-nowrap">
            <PlusCircle className="w-4 h-4" /> Novo Desvio
          </button>
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-12 gap-3 items-center">
        <div className="lg:col-span-2">
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Data Inicial</label>
          <input type="date" value={dateStart} onChange={(e) => setDateStart(e.target.value)} className="w-full px-2.5 py-1.5 border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-gray-800 focus:outline-none focus:border-brand-dark" />
        </div>
        <div className="lg:col-span-2">
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Data Final</label>
          <input type="date" value={dateEnd} onChange={(e) => setDateEnd(e.target.value)} min={dateStart || undefined} className="w-full px-2.5 py-1.5 border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-gray-800 focus:outline-none focus:border-brand-dark" />
        </div>
        <div className="lg:col-span-3">
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Gravidade</label>
          <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className="w-full px-2.5 py-1.5 border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-gray-800 focus:outline-none focus:border-brand-dark">
            <option value="">Todas</option>
            {PRIORITY_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
        <div className="lg:col-span-3">
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Tipo de Desvio</label>
          <select value={typeId} onChange={(e) => setTypeId(e.target.value)} className="w-full px-2.5 py-1.5 border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-gray-800 focus:outline-none focus:border-brand-dark">
            <option value="">Todos</option>
            {types.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div className="col-span-2 sm:col-span-4 lg:col-span-2 flex flex-col justify-between h-full bg-gray-50 p-2.5 rounded-xl border border-gray-100">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-gray-700">Filtros</span>
            <button onClick={resetFilters} className="text-[11px] font-bold text-brand-dark hover:underline">Limpar</button>
          </div>
          <p className="text-[10px] text-gray-400 italic leading-tight mt-1">Para limpar: Todas / Todos</p>
        </div>
      </div>

      {data.overdueAlert.count > 0 && (
        <div className="bg-red-50 border-l-4 border-red-600 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="p-2.5 bg-red-100 text-red-700 rounded-xl shrink-0"><AlarmClockOff className="w-5 h-5" /></div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-red-800">Alerta de SLA Vencido (&gt; {data.kpis.slaDays} dias)</span>
                <span className="bg-red-600 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full">{data.overdueAlert.count} tratativa(s) atrasada(s)</span>
              </div>
              <p className="text-xs text-red-700 mt-0.5">Maior atraso: {data.overdueAlert.oldestDays} dias.</p>
            </div>
          </div>
          <button onClick={() => navigate("/desvios?status=ABERTO")} className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-sm transition shrink-0 flex items-center justify-center gap-1.5">
            <Filter className="w-3.5 h-3.5" /> Ver Pendentes Vencidas
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <KpiCard label="Total de Desvios" value={data.kpis.total} sub={`Média de ${data.kpis.avgPerMonth.toFixed(1).replace(".", ",")} por mês`} />
        <KpiCard label="Condutores c/ Desvio" value={data.kpis.driversWithDev} sub={`Com reincidência: ${data.kpis.recidivistDrivers}`} accent="border-t-brand-lime" />
        <KpiCard label="% Tratativas Concluídas" value={formatPercent(data.kpis.conclusaoPct)} sub={`Pendentes: ${data.kpis.pendentes}`} accent="border-t-emerald-600" />
        <KpiCard label="% Concluídas no Prazo" value={formatPercent(data.kpis.slaPct)} sub={`SLA de tratativa: ${data.kpis.slaDays} dias`} accent="border-t-blue-600" />
        <KpiCard label="% de Reincidência" value={formatPercent(data.kpis.reincPct)} sub={`Ocorrências repetidas: ${data.kpis.repeatedOccurrences}`} accent="border-t-amber-500" />
        <KpiCard label="Condutores Críticos" value={data.kpis.criticalDrivers} sub={`Atenção: ${data.kpis.attentionDrivers} | Monitorar: ${data.kpis.monitorDrivers}`} accent="border-t-red-600" valueClass="text-red-600" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-bold text-gray-900 text-sm sm:text-base">Evolução mensal de desvios e % de reincidência</h3>
              <p className="text-xs text-gray-400">Volume mensal de ocorrências vs. taxa de reincidência</p>
            </div>
            <span className="p-2 bg-brand-light text-brand-dark rounded-xl"><BarChart3 className="w-4 h-4" /></span>
          </div>
          <div className="relative h-72"><MonthlyEvolutionChart series={data.monthlySeries} /></div>
        </div>

        <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-bold text-gray-900 text-sm sm:text-base">% de tratativas concluídas e no prazo</h3>
              <p className="text-xs text-gray-400">Acompanhamento mensal de conclusão e cumprimento do SLA</p>
            </div>
            <span className="p-2 bg-emerald-50 text-emerald-700 rounded-xl"><TrendingUp className="w-4 h-4" /></span>
          </div>
          <div className="relative h-72"><SlaTrendChart series={data.monthlySeries} /></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-bold text-gray-900 text-base sm:text-lg flex items-center gap-2">
                <span className="p-1.5 bg-red-50 text-red-600 rounded-lg"><Award className="w-5 h-5" /></span>
                Top 10 Condutores com Mais Desvios
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">Ranking de reincidência por motorista para ação preventiva e reciclagem</p>
            </div>
            <button onClick={() => navigate("/condutores")} className="text-xs font-bold text-brand-dark hover:underline self-start sm:self-auto">Ver todos &rarr;</button>
          </div>
          <div className="space-y-3">
            {data.topDrivers.length === 0 && <p className="text-xs text-gray-400 italic">Nenhum condutor com desvio registrado.</p>}
            {data.topDrivers.map((m, idx) => {
              const maxDevs = Math.max(...data.topDrivers.map((d) => d.total), 1);
              const pct = Math.round((m.total / maxDevs) * 100);
              const dismissed = m.status === "DESLIGADO";
              return (
                <div
                  key={m.id}
                  onClick={() => navigate(`/condutores/${m.id}`)}
                  className={`p-3 rounded-xl transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    dismissed ? "bg-gray-100 hover:bg-gray-200/70 border border-dashed border-gray-300" : "bg-gray-50 hover:bg-gray-100 border border-gray-200/70"
                  }`}
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <span className={`w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0 ${dismissed ? "bg-gray-400" : "bg-brand-dark"}`}>#{idx + 1}</span>
                    <div className="min-w-0">
                      <h4 className={`text-xs sm:text-sm font-bold truncate ${dismissed ? "text-gray-500" : "text-gray-900"}`}>{m.name}</h4>
                      {/* Selo na linha da matrícula, para não roubar espaço do nome. */}
                      <div className="flex items-center gap-2 min-w-0">
                        <p className="text-[11px] text-gray-500 truncate">RE: {m.registration}</p>
                        {dismissed && <DriverStatusBadge status={m.status} dismissedAt={m.dismissedAt} className="shrink-0" />}
                      </div>
                    </div>
                  </div>
                  <div className={`flex items-center space-x-3 shrink-0 ${dismissed ? "opacity-70 grayscale" : ""}`}>
                    <div className="w-24 sm:w-32 bg-gray-200 rounded-full h-2 overflow-hidden hidden sm:block">
                      <div className={`h-full rounded-full ${dismissed ? "bg-gray-400" : "bg-brand-dark"}`} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs font-extrabold text-gray-900">{m.total} desvios</span>
                    <FarolBadge farol={m.farol} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-gray-900 text-base sm:text-lg">Desvios por Natureza / Tipo</h3>
              <p className="text-xs text-gray-500">Ranking ordenado por quantidade</p>
            </div>
            <span className="p-2 bg-brand-light text-brand-dark rounded-xl"><BarChartHorizontal className="w-5 h-5" /></span>
          </div>
          <div className="w-full relative h-80">
            <SimpleBar horizontal labels={Object.keys(data.byType)} data={Object.values(data.byType)} color="#2d3714" />
          </div>
        </div>
      </div>

      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <h3 className="font-bold text-gray-900 text-base sm:text-lg flex items-center gap-2">
            <span className="p-1.5 bg-amber-50 text-amber-700 rounded-lg"><Truck className="w-5 h-5" /></span>
            Ranking de Veículos / Placas Críticas
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {data.topVehicles.length === 0 && <p className="col-span-full text-xs text-gray-400 italic">Nenhum veículo registrado no filtro atual.</p>}
          {data.topVehicles.map((v, idx) => {
            const isAlert = v.total >= 3 || v.critical >= 2;
            return (
              <div key={v.plate} className="p-3.5 bg-gray-50 hover:bg-gray-100 rounded-xl border border-gray-200/80 transition flex flex-col justify-between gap-2">
                <div onClick={() => navigate(`/desvios?search=${v.plate}`)} className="flex items-center justify-between gap-2 cursor-pointer">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-brand-dark text-brand-lime text-[11px] font-extrabold flex items-center justify-center shrink-0">#{idx + 1}</span>
                    <span className="font-mono font-extrabold text-sm text-gray-900 bg-white px-2 py-0.5 rounded border border-gray-200 truncate">{v.plate}</span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${isAlert ? "bg-red-100 text-red-700 border-red-200" : "bg-amber-100 text-amber-800 border-amber-200"}`}>{v.total} {v.total === 1 ? "desvio" : "desvios"}</span>
                </div>
                <div className="text-[11px] text-gray-600 truncate">{v.department}</div>
                <div className="pt-1.5 border-t border-gray-200/70 flex items-center justify-between gap-2 text-[10px] text-gray-500">
                  <span className="shrink-0 font-semibold text-brand-dark">{v.driverCount} condutor(es)</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); setEditingVehicle({ plate: v.plate, frota: v.frota }); }}
                    className="flex items-center gap-1 text-[10px] font-semibold text-gray-500 hover:text-brand-dark shrink-0"
                    title="Atribuir frota a este veículo"
                  >
                    <Pencil className="w-3 h-3" /> {v.frota || "Atribuir frota"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100">
          <h3 className="font-bold text-gray-800 text-base mb-4">Status das Tratativas</h3>
          <div className="relative h-60">
            <SimpleDoughnut labels={["Aberto", "Em Tratativa", "Fechado"]} data={[data.byStatus.ABERTO, data.byStatus.EM_TRATATIVA, data.byStatus.FECHADO]} colors={["#ef4444", "#f59e0b", "#10b981"]} />
          </div>
        </div>
        <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100">
          <h3 className="font-bold text-gray-800 text-base mb-4">Desvios por Contrato / Unidade</h3>
          <div className="relative h-60">
            <SimpleBar labels={Object.keys(data.byDepartment)} data={Object.values(data.byDepartment)} />
          </div>
        </div>
        <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100 md:col-span-2 lg:col-span-1">
          <h3 className="font-bold text-gray-800 text-base mb-4">Gravidade / Potencial de Risco</h3>
          <div className="relative h-60">
            <SimpleDoughnut labels={[PRIORITY_LABEL.BAIXA, PRIORITY_LABEL.MEDIA, PRIORITY_LABEL.ALTA, PRIORITY_LABEL.CRITICA]} data={[data.byPriority.BAIXA, data.byPriority.MEDIA, data.byPriority.ALTA, data.byPriority.CRITICA]} colors={["#3b82f6", "#f59e0b", "#f97316", "#ef4444"]} />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-gray-800 text-base flex items-center gap-2"><History className="w-5 h-5 text-brand-dark" /> Últimos Desvios Registrados</h3>
          <button onClick={() => navigate("/desvios")} className="text-xs font-semibold text-brand-dark hover:underline">Gerenciar todos</button>
        </div>
        <div className="divide-y divide-gray-100">
          {data.recentActivity.length === 0 && <p className="text-xs text-gray-400 italic py-2">Nenhum registro recente.</p>}
          {data.recentActivity.map((d) => (
            <div key={d.id} onClick={() => navigate(`/desvios?open=${d.id}`)} className="py-3 px-2 rounded-xl hover:bg-gray-50 transition cursor-pointer flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-gray-900 truncate">{d.title}</h4>
                <p className="text-[11px] text-gray-500 truncate">{d.driver} &bull; <span className="font-mono">{d.plate}</span> &bull; {formatDate(d.occurredAt)}</p>
              </div>
              <StatusBadge status={d.status} />
            </div>
          ))}
        </div>
      </div>

      <NewDeviationModal open={newDeviationOpen} onClose={() => setNewDeviationOpen(false)} />
      <ImportSpreadsheetModal open={importOpen} onClose={() => setImportOpen(false)} />
      {editingVehicle && (
        <EditVehicleFrotaModal
          open={Boolean(editingVehicle)}
          onClose={() => setEditingVehicle(null)}
          plate={editingVehicle.plate}
          currentFrota={editingVehicle.frota}
        />
      )}
    </div>
  );
}
