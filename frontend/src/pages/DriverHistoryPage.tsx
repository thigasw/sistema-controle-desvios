import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus } from "lucide-react";
import { getDriver, getDriverDeviations, listAllDriversRanked } from "../api/drivers";
import { getSettings } from "../api/settings";
import { StatusBadge } from "../components/ui/Badge";
import { Pagination } from "../components/ui/Pagination";
import { formatDate } from "../utils/labels";
import { NewDeviationModal } from "../components/deviations/NewDeviationModal";
import { ViewDeviationModal } from "../components/deviations/ViewDeviationModal";
import { DeviationFormModal } from "../components/deviations/DeviationFormModal";
import { SimpleBar } from "../components/charts/SimpleBar";
import { Deviation, Settings } from "../types";

const HISTORY_PAGE_SIZE = 10;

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

  useEffect(() => {
    setHistoryPage(1);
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

  const historyTotalPages = Math.max(1, Math.ceil(sorted.length / HISTORY_PAGE_SIZE));
  const pagedHistory = sorted.slice((historyPage - 1) * HISTORY_PAGE_SIZE, historyPage * HISTORY_PAGE_SIZE);

  if (!driver) return <div className="text-center py-20 text-gray-400 text-sm">Carregando...</div>;

  return (
    <div className="space-y-6">
      <div className="bg-[#0b2343] text-white rounded-2xl p-5 sm:p-6 shadow-lg border-b-4 border-brand-lime flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-lg sm:text-2xl font-extrabold tracking-wide uppercase">{driver.name}</h2>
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
          <span className="text-[11px] text-gray-600 font-medium">#{rankIdx + 1} de {allDrivers.length} • {driver.points} pts</span>
        </div>
        <div className="bg-white border-t-4 border-[#0b2343] rounded-xl p-4 text-center shadow-sm border border-gray-100 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">Total de Desvios</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-gray-900 my-2">{deviations.length}</div>
          <span className="text-[11px] text-gray-500 truncate">Principal: {typeCounts[0]?.[0] ?? "-"}</span>
        </div>
        <div className="bg-white border-t-4 border-amber-500 rounded-xl p-4 text-center shadow-sm border border-gray-100 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">Tipos Repetidos</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-gray-900 my-2">{typeCounts.filter(([, c]) => c > 1).length}</div>
        </div>
        <div className="bg-white border-t-4 border-red-600 rounded-xl p-4 text-center shadow-sm border border-gray-100 flex flex-col justify-between">
          <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wider">Pendentes</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-red-600 my-2">{pendCount}</div>
        </div>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white p-5 rounded-2xl shadow-sm border border-gray-200">
          <h3 className="font-extrabold text-[#0b2343] text-sm sm:text-base uppercase tracking-wide border-b-2 border-amber-400 pb-2 mb-4">Desvios por Tipo</h3>
          <div className="relative h-64">
            <SimpleBar horizontal labels={typeCounts.map(([t]) => t)} data={typeCounts.map(([, c]) => c)} color="#0b2343" />
          </div>
        </div>
        <div className="lg:col-span-6 bg-white p-5 rounded-2xl shadow-sm border border-gray-200">
          <h3 className="font-extrabold text-[#0b2343] text-sm sm:text-base uppercase tracking-wide border-b-2 border-amber-400 pb-2 mb-4">Consolidado Individual</h3>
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
                <tr key={t}>
                  <td className="py-2.5 px-3 font-semibold text-gray-800">{t}</td>
                  <td className="py-2.5 px-3 text-center font-extrabold text-gray-900">{qty}</td>
                  <td className="py-2.5 px-3 text-center text-gray-600">{Math.round((qty / deviations.length) * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
          <h3 className="font-extrabold text-[#0b2343] text-sm sm:text-base uppercase tracking-wide">Histórico Detalhado de Ocorrências</h3>
          <button onClick={() => setNewDeviationOpen(true)} className="bg-brand-dark hover:bg-brand-darker text-white text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 self-start sm:self-auto">
            <Plus className="w-3.5 h-3.5" /> Registrar Desvio
          </button>
        </div>
        <div className="divide-y divide-gray-100">
          {sorted.length === 0 && <p className="text-xs text-gray-400 italic py-4">Nenhuma ocorrência registrada para este condutor.</p>}
          {pagedHistory.map((d) => (
            <div key={d.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-brand-dark">{d.code}</span>
                  <span className="text-xs text-gray-400">&bull; {formatDate(d.occurredAt)} &bull; {d.plate}</span>
                </div>
                <p className="text-sm font-bold text-gray-900 mt-0.5">{d.title}</p>
                <p className="text-xs text-gray-500">Medida: {d.action?.name ?? "-"} &bull; Resp: {d.owner}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <StatusBadge status={d.status} />
                <button onClick={() => setViewId(d.id)} className="px-3 py-1.5 bg-gray-100 hover:bg-brand-light text-brand-dark rounded-xl text-xs font-bold transition">Detalhes</button>
              </div>
            </div>
          ))}
        </div>
        {sorted.length > 0 && (
          <Pagination page={historyPage} totalPages={historyTotalPages} total={sorted.length} pageSize={HISTORY_PAGE_SIZE} onPageChange={setHistoryPage} />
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
