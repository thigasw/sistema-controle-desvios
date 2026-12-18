import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus, X } from "lucide-react";
import { getDriver, getDriverDeviations, listAllDriversRanked } from "../api/drivers";
import { getSettings } from "../api/settings";
import { DriverStatusBadge, StatusBadge } from "../components/ui/Badge";
import { Pagination } from "../components/ui/Pagination";
import { formatDate } from "../utils/labels";
import { NewDeviationModal } from "../components/deviations/NewDeviationModal";
import { ViewDeviationModal } from "../components/deviations/ViewDeviationModal";
import { DeviationFormModal } from "../components/deviations/DeviationFormModal";
import { SimpleBar } from "../components/charts/SimpleBar";
import { DriverFarolSection } from "../components/farol/DriverFarolSection";
import { Deviation, Settings } from "../types";

const HISTORY_PAGE_SIZE = 10;

// Recorte do histórico: os cards "Tipos Repetidos" e "Pendentes" levam direto para cá já filtrados.
type HistoryView = "all" | "repeated" | "pending";

// As ações recomendadas em si são configuráveis (Regras de SLA/Farol) — aqui só mapeamos o
// farol calculado para o campo correspondente em Settings.
function recommendationFor(farol: string | undefined, settings: Settings | undefined) {
  if (!farol || !settings) return "-";
  if (farol === "Crítico") return settings.recommendationCritico;
  if (farol === "Atenção") return settings.recommendationAtencao;
  return settings.recommendationNormal;
}

export function DriverHistoryPage() {
  const { driverId } = useParams<{ driverId: string }>();
  const navigate = useNavigate();
  const [newDeviationOpen, setNewDeviationOpen] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Deviation | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyView, setHistoryView] = useState<HistoryView>("all");
  const [typeFilter, setTypeFilter] = useState("");
  const historyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHistoryPage(1);
    setHistoryView("all");
    setTypeFilter("");
  }, [driverId]);

  const { data: driver } = useQuery({ queryKey: ["driver", driverId], queryFn: () => getDriver(driverId!), enabled: !!driverId });
  const { data: deviations = [] } = useQuery({ queryKey: ["driver-deviations", driverId], queryFn: () => getDriverDeviations(driverId!), enabled: !!driverId });
  const { data: allDrivers = [] } = useQuery({ queryKey: ["drivers", "ranking"], queryFn: listAllDriversRanked });
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: getSettings });

  const rankIdx = allDrivers.findIndex((d) => d.id === driverId);

  const typeCounts = useMemo(() => {
    const map: Record<string, number> = {};
    deviations.forEach((d) => (map[d.type.name] = (map[d.type.name] ?? 0) + 1));
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [deviations]);

  const closedCount = deviations.filter((d) => d.status === "FECHADO").length;
  const pendCount = deviations.filter((d) => d.status !== "FECHADO").length;
  const closedPct = deviations.length ? Math.round((closedCount / deviations.length) * 100) : 100;
  const sorted = [...deviations].sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  const lastDev = sorted[0];
  const daysAgo = lastDev ? Math.floor((Date.now() - new Date(lastDev.occurredAt).getTime()) / 86_400_000) : null;

  const repeatedTypes = useMemo(() => new Set(typeCounts.filter(([, c]) => c > 1).map(([t]) => t)), [typeCounts]);
  const filteredHistory = sorted.filter(
    (d) =>
      (historyView === "all" ||
        (historyView === "repeated" && repeatedTypes.has(d.type.name)) ||
        (historyView === "pending" && d.status !== "FECHADO")) &&
      (!typeFilter || d.type.name === typeFilter),
  );
  const hasFilter = historyView !== "all" || typeFilter !== "";

  const historyTotalPages = Math.max(1, Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE));
  const pagedHistory = filteredHistory.slice((historyPage - 1) * HISTORY_PAGE_SIZE, historyPage * HISTORY_PAGE_SIZE);

  // Clicar de novo no card já ativo desfaz o filtro.
  function showInHistory(view: HistoryView, type = "") {
    const same = view === historyView && type === typeFilter;
    setHistoryView(same ? "all" : view);
    setTypeFilter(same ? "" : type);
    setHistoryPage(1);
    historyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function clearFilters() {
    setHistoryView("all");
    setTypeFilter("");
    setHistoryPage(1);
  }
  const cardActive = (view: HistoryView) => (historyView === view && !typeFilter ? "ring-2 ring-offset-2 ring-brand-dark" : "");

  if (!driver) return <div className="text-center py-20 text-gray-400 text-sm">Carregando...</div>;

  return (
    <div className="space-y-6">
      <div className="bg-[#0b2343] text-white rounded-2xl p-5 sm:p-6 shadow-lg border-b-4 border-brand-lime flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-2xl font-extrabold tracking-wide uppercase">{driver.name}</h2>
            {driver.status !== "ATIVO" && <DriverStatusBadge status={driver.status} dismissedAt={driver.dismissedAt} className="bg-white/15! text-white! border-white/30!" />}
          </div>
          <p className="text-xs sm:text-sm text-blue-200 mt-1">RE: {driver.registration} • {driver.department?.name}</p>
        </div>
        <button onClick={() => navigate("/condutores")} className="bg-white/10 hover:bg-white/20 text-white border border-white/25 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition flex items-center gap-2 shrink-0">
          <ArrowLeft className="w-4 h-4" /> Voltar para Condutores
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <div className="bg-red-50 border-t-4 border-[#0b2343] rounded-xl p-4 text-center shadow-sm flex flex-col justify-between">
          <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">Farol • Ranking</span>
          <div className="text-xl sm:text-2xl font-extrabold text-red-600 my-2">{driver.farol}</div>
          <span className="text-[11px] text-gray-600 font-medium" title="Pontos dos desvios ainda pendentes (Aberto / Em Tratativa)">#{rankIdx + 1} de {allDrivers.length} • {driver.points} pts pendentes</span>
        </div>
        <div className="bg-white border-t-4 border-[#0b2343] rounded-xl p-4 text-center shadow-sm border border-gray-100 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">Total de Desvios</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-gray-900 my-2">{deviations.length}</div>
          <span className="text-[11px] text-gray-500 truncate">Principal: {typeCounts[0]?.[0] ?? "-"}</span>
        </div>
        <button
          type="button"
          onClick={() => showInHistory("repeated")}
          title="Ver no histórico só as ocorrências de tipos repetidos"
          className={`bg-white border-t-4 border-amber-500 rounded-xl p-4 text-center shadow-sm border border-gray-100 flex flex-col justify-between cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition ${cardActive("repeated")}`}
        >
          <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">Tipos Repetidos</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-gray-900 my-2">{repeatedTypes.size}</div>
          <span className="text-[11px] text-amber-700 font-semibold">Ver ocorrências ↓</span>
        </button>
        <button
          type="button"
          onClick={() => showInHistory("pending")}
          title="Ver no histórico só as tratativas pendentes"
          className={`bg-white border-t-4 border-red-600 rounded-xl p-4 text-center shadow-sm border border-gray-100 flex flex-col justify-between cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition ${cardActive("pending")}`}
        >
          <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">Pendentes</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-red-600 my-2">{pendCount}</div>
          <span className="text-[11px] text-red-700 font-semibold">Ver ocorrências ↓</span>
        </button>
        <div className="bg-white border-t-4 border-emerald-600 rounded-xl p-4 text-center shadow-sm border border-gray-100 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">% Concluído</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-gray-900 my-2">{closedPct}%</div>
        </div>
        <div className="bg-white border-t-4 border-[#0b2343] rounded-xl p-4 text-center shadow-sm border border-gray-100 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">Último Desvio</span>
          <div className="text-lg sm:text-xl font-extrabold text-gray-900 my-2">{lastDev ? formatDate(lastDev.occurredAt) : "-"}</div>
          <span className="text-[11px] text-gray-500">{daysAgo !== null ? `há ${daysAgo} dias` : "-"}</span>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden text-xs sm:text-sm">
        <div className="bg-amber-50/90 border-b border-amber-200/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
          <span className="font-extrabold text-amber-900 uppercase text-xs tracking-wider shrink-0">Ação Recomendada:</span>
          <span className="font-bold text-gray-900">{recommendationFor(driver.farol, settings)}</span>
        </div>
      </div>

      <DriverFarolSection driverId={driver.id} driverName={driver.name} settings={settings} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white p-5 rounded-2xl shadow-sm border border-gray-200">
          <h3 className="font-extrabold text-[#0b2343] text-sm sm:text-base uppercase tracking-wide border-b-2 border-amber-400 pb-2 mb-4">Desvios por Tipo</h3>
          <div className="relative h-64">
            <SimpleBar horizontal labels={typeCounts.map(([t]) => t)} data={typeCounts.map(([, c]) => c)} color="#0b2343" />
          </div>
        </div>
        <div className="lg:col-span-6 bg-white p-5 rounded-2xl shadow-sm border border-gray-200">
          <h3 className="font-extrabold text-[#0b2343] text-sm sm:text-base uppercase tracking-wide border-b-2 border-amber-400 pb-2 mb-4">Consolidado Individual</h3>
          <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#0b2343] text-white uppercase text-[11px] tracking-wider">
                <th className="py-2.5 px-3 rounded-tl-lg">Tipo</th>
                <th className="py-2.5 px-3 text-center">Qtd</th>
                <th className="py-2.5 px-3 text-center rounded-tr-lg">% do Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {typeCounts.map(([t, qty]) => (
                <tr
                  key={t}
                  onClick={() => showInHistory("all", t)}
                  title="Ver este tipo no histórico"
                  className={`cursor-pointer hover:bg-brand-light/40 transition ${typeFilter === t ? "bg-brand-light/60" : ""}`}
                >
                  <td className="py-2.5 px-3 font-semibold text-gray-800">{t}</td>
                  <td className="py-2.5 px-3 text-center font-extrabold text-gray-900">{qty}</td>
                  <td className="py-2.5 px-3 text-center text-gray-600">{Math.round((qty / deviations.length) * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <p className="text-[11px] text-gray-400 mt-2">Clique num tipo para ver as ocorrências dele no histórico.</p>
        </div>
      </div>

      <div ref={historyRef} className="scroll-mt-32 lg:scroll-mt-24 bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-gray-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
          <h3 className="font-extrabold text-[#0b2343] text-sm sm:text-base uppercase tracking-wide">Histórico Detalhado de Ocorrências</h3>
          <button onClick={() => setNewDeviationOpen(true)} className="bg-brand-dark hover:bg-brand-darker text-white text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 self-start sm:self-auto">
            <Plus className="w-3.5 h-3.5" /> Registrar Desvio
          </button>
        </div>
        {sorted.length > 0 && (
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="inline-flex rounded-xl bg-gray-100 p-1 self-start" role="group" aria-label="Recorte do histórico">
              {([
                ["all", `Todos (${sorted.length})`],
                ["repeated", `Repetidos (${sorted.filter((d) => repeatedTypes.has(d.type.name)).length})`],
                ["pending", `Pendentes (${pendCount})`],
              ] as [HistoryView, string][]).map(([view, label]) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => {
                    setHistoryView(view);
                    setHistoryPage(1);
                  }}
                  aria-pressed={historyView === view}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                    historyView === view ? "bg-white text-brand-dark shadow-sm" : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setHistoryPage(1);
              }}
              aria-label="Filtrar por tipo de desvio"
              className="w-full lg:w-72 border border-gray-200 rounded-xl px-3 py-2 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-lime"
            >
              <option value="">Todos os tipos de desvio</option>
              {typeCounts.map(([t, qty]) => (
                <option key={t} value={t}>
                  {t} ({qty})
                </option>
              ))}
            </select>
            {hasFilter && (
              <button type="button" onClick={clearFilters} className="text-xs font-bold text-gray-500 hover:text-red-600 flex items-center gap-1 self-start lg:self-auto lg:ml-auto">
                <X className="w-3.5 h-3.5" /> Limpar filtros
              </button>
            )}
          </div>
        )}
        {hasFilter && (
          <p className="text-xs text-gray-500">
            Mostrando <b>{filteredHistory.length}</b> de {sorted.length} ocorrências.
          </p>
        )}
        <div className="divide-y divide-gray-100">
          {sorted.length === 0 && <p className="text-xs text-gray-400 italic py-4">Nenhuma ocorrência registrada para este condutor.</p>}
          {sorted.length > 0 && filteredHistory.length === 0 && (
            <p className="text-xs text-gray-400 italic py-4">Nenhuma ocorrência com esses filtros.</p>
          )}
          {pagedHistory.map((d) => (
            <div key={d.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-mono text-xs font-bold text-brand-dark">{d.code}</span>
                  <span className="text-xs text-gray-400">&bull; {formatDate(d.occurredAt)} &bull; {d.plate}</span>
                  <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-1.5 py-0.5">{d.type.name}</span>
                </div>
                <p className="text-sm font-bold text-gray-900 mt-0.5 break-words">{d.title}</p>
                <p className="text-xs text-gray-500 break-words">Medida: {d.action?.name ?? "-"} &bull; Resp: {d.owner}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <StatusBadge status={d.status} />
                <button onClick={() => setViewId(d.id)} className="px-3 py-1.5 bg-gray-100 hover:bg-brand-light text-brand-dark rounded-xl text-xs font-bold transition">Detalhes</button>
              </div>
            </div>
          ))}
        </div>
        {filteredHistory.length > 0 && (
          <Pagination page={historyPage} totalPages={historyTotalPages} total={filteredHistory.length} pageSize={HISTORY_PAGE_SIZE} onPageChange={setHistoryPage} />
        )}
      </div>

      <NewDeviationModal open={newDeviationOpen} onClose={() => setNewDeviationOpen(false)} presetDriverId={driverId} />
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
    </div>
  );
}
