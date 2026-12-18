import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { History, Search, Siren, Repeat, TrendingDown, Users } from "lucide-react";
import { getFarolRecurrence, listFarolEvents } from "../api/farolHistory";
import { useParametersList } from "../hooks/useParametersList";
import { DriverStatusBadge } from "../components/ui/Badge";
import { Pagination } from "../components/ui/Pagination";
import { FarolChange, FarolPill } from "../components/farol/FarolChange";
import { FAROL_REASON_LABEL, formatDateTime, formatEventDate } from "../utils/labels";
import { FarolLevel, FarolReason } from "../types";

const RANKING_PAGE_SIZE = 15;
const EVENTS_PAGE_SIZE = 20;
const input = "w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark";

// Histórico de Farol: reincidência (quantas vezes cada condutor entrou em Crítico/Atenção e se
// recuperou) e a linha do tempo de todas as mudanças. Os filtros ficam na URL (link compartilhável).
export function FarolHistoryPage() {
  const navigate = useNavigate();
  const departments = useParametersList("departments");
  const [params, setParams] = useSearchParams();
  const filters = {
    search: params.get("busca") || undefined,
    departmentId: params.get("contrato") || undefined,
    dateStart: params.get("de") || undefined,
    dateEnd: params.get("ate") || undefined,
  };
  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setRankingPage(1);
    setEventsPage(1);
  }

  const [rankingPage, setRankingPage] = useState(1);
  const [eventsPage, setEventsPage] = useState(1);
  const [toFarol, setToFarol] = useState<FarolLevel | "">("");
  const [reason, setReason] = useState<FarolReason | "">("");

  const recurrence = useQuery({ queryKey: ["farol-history", "recurrence", filters], queryFn: () => getFarolRecurrence(filters) });
  const events = useQuery({
    queryKey: ["farol-history", "events", filters, toFarol, reason, eventsPage],
    queryFn: () => listFarolEvents({ ...filters, toFarol: toFarol || undefined, reason: reason || undefined, page: eventsPage, pageSize: EVENTS_PAGE_SIZE }),
  });

  const rows = recurrence.data?.drivers ?? [];
  const rankingTotalPages = Math.max(1, Math.ceil(rows.length / RANKING_PAGE_SIZE));
  const pagedRows = rows.slice((rankingPage - 1) * RANKING_PAGE_SIZE, rankingPage * RANKING_PAGE_SIZE);
  const summary = recurrence.data?.summary;
  const hasFilter = Object.values(filters).some(Boolean);

  const kpis = [
    { label: "Já ficaram Críticos", value: summary?.driversEverCritical, icon: Siren, cls: "text-red-600 bg-red-50" },
    { label: "Reincidentes em Crítico", hint: "2 ou mais entradas", value: summary?.recurrentCritical, icon: Repeat, cls: "text-red-700 bg-red-100" },
    { label: "Entradas em Crítico", value: summary?.criticalEntries, icon: Users, cls: "text-amber-700 bg-amber-50" },
    { label: "Recuperações", hint: "voltaram ao Normal", value: summary?.recoveries, icon: TrendingDown, cls: "text-emerald-700 bg-emerald-50" },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100">
        <h2 className="text-lg sm:text-xl font-bold text-gray-800 flex items-center gap-2">
          <History className="w-5 h-5 text-brand-dark" /> Histórico de Farol
        </h2>
        <p className="text-xs text-gray-500 mt-1">
          Cada mudança de pontuação dos condutores fica registrada aqui. Os pontos vêm só dos desvios pendentes: concluir a tratativa retira os
          pontos e o farol desce. Use para acompanhar quem volta a ficar Crítico.
        </p>
      </div>

      <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative sm:col-span-2">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400"><Search className="w-4 h-4" /></span>
          <input value={filters.search ?? ""} onChange={(e) => setParam("busca", e.target.value)} placeholder="Buscar condutor por nome ou matrícula..." className={`${input} pl-9`} />
        </div>
        <select aria-label="Contrato" value={filters.departmentId ?? ""} onChange={(e) => setParam("contrato", e.target.value)} className={input}>
          <option value="">Todos os Contratos</option>
          {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-xs text-gray-500">
          De <input type="date" aria-label="Data inicial" value={filters.dateStart ?? ""} onChange={(e) => setParam("de", e.target.value)} className={input} />
        </label>
        <label className="flex items-center gap-2 text-xs text-gray-500">
          Até <input type="date" aria-label="Data final" value={filters.dateEnd ?? ""} onChange={(e) => setParam("ate", e.target.value)} className={input} />
        </label>
        {hasFilter && (
          <button type="button" onClick={() => { setParams({}, { replace: true }); setRankingPage(1); setEventsPage(1); }} className="sm:col-span-2 lg:col-span-5 justify-self-start text-xs font-bold text-brand-dark hover:underline">
            Limpar filtros
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex items-center gap-3">
            <span className={`p-2.5 rounded-xl shrink-0 ${k.cls}`}><k.icon className="w-5 h-5" /></span>
            <div className="min-w-0">
              <span className="block text-[10px] sm:text-[11px] font-bold text-gray-500 uppercase tracking-wider leading-tight">{k.label}</span>
              <span className="text-xl sm:text-2xl font-extrabold text-gray-900">{k.value ?? "–"}</span>
              {k.hint && <span className="block text-[10px] text-gray-400">{k.hint}</span>}
            </div>
          </div>
        ))}
      </div>

      {/* Ranking de reincidência */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-5 pt-5 pb-3">
          <h3 className="font-bold text-gray-900 text-base">Reincidência por condutor</h3>
          <p className="text-xs text-gray-500">Ordenado por quem mais entrou em Crítico no período. Clique para ver o histórico do condutor.</p>
        </div>
        {recurrence.isLoading ? (
          <p className="px-5 pb-5 text-xs text-gray-400">Carregando...</p>
        ) : rows.length === 0 ? (
          <p className="px-5 pb-5 text-xs text-gray-400 italic">Nenhuma mudança de farol no filtro escolhido.</p>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-gray-50 text-[11px] uppercase tracking-wider text-gray-500">
                    <th className="py-2.5 px-4">Condutor</th>
                    <th className="py-2.5 px-3 text-center">Entradas em Crítico</th>
                    <th className="py-2.5 px-3 text-center">Entradas em Atenção</th>
                    <th className="py-2.5 px-3 text-center">Voltou ao Normal</th>
                    <th className="py-2.5 px-3 text-center">Pico</th>
                    <th className="py-2.5 px-3">Farol atual</th>
                    <th className="py-2.5 px-4">Último Crítico</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {pagedRows.map((r) => {
                    const dismissed = r.driver.status === "DESLIGADO";
                    return (
                      <tr key={r.driver.id} onClick={() => navigate(`/condutores/${r.driver.id}`)} className={`cursor-pointer hover:bg-gray-50 ${dismissed ? "bg-gray-50/80 text-gray-500" : ""}`}>
                        <td className="py-3 px-4">
                          <div className={`font-bold ${dismissed ? "text-gray-500" : "text-gray-900"}`}>{r.driver.name}</div>
                          <div className="flex items-center gap-2 text-[11px] text-gray-500">
                            <span>RE: {r.driver.registration} • {r.driver.department.name}</span>
                            {dismissed && <DriverStatusBadge status={r.driver.status} dismissedAt={r.driver.dismissedAt} />}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className={`inline-flex min-w-8 justify-center px-2 py-0.5 rounded-full font-extrabold ${r.criticalEntries >= 2 ? "bg-red-600 text-white" : r.criticalEntries === 1 ? "bg-red-50 text-red-700" : "text-gray-400"}`}>
                            {r.criticalEntries}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-semibold text-amber-700">{r.attentionEntries}</td>
                        <td className="py-3 px-3 text-center font-semibold text-emerald-700">{r.recoveries}</td>
                        <td className="py-3 px-3 text-center font-semibold">{r.peakPoints} pts</td>
                        <td className="py-3 px-3"><span className="inline-flex items-center gap-1.5"><FarolPill level={r.currentFarol} /><span className="text-[11px] text-gray-500">{r.currentPoints} pts</span></span></td>
                        <td className="py-3 px-4 text-xs text-gray-600">{r.lastCriticalAt ? formatEventDate(r.lastCriticalAt) : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-gray-100">
              {pagedRows.map((r) => {
                const dismissed = r.driver.status === "DESLIGADO";
                return (
                  <button key={r.driver.id} type="button" onClick={() => navigate(`/condutores/${r.driver.id}`)} className={`w-full text-left px-4 py-3 space-y-2 ${dismissed ? "bg-gray-50" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className={`font-bold text-sm ${dismissed ? "text-gray-500" : "text-gray-900"}`}>{r.driver.name}</div>
                        <div className="text-[11px] text-gray-500">RE: {r.driver.registration}</div>
                        {dismissed && <DriverStatusBadge status={r.driver.status} dismissedAt={r.driver.dismissedAt} className="mt-1" />}
                      </div>
                      <span className="inline-flex items-center gap-1 shrink-0"><FarolPill level={r.currentFarol} /><span className="text-[11px] text-gray-500">{r.currentPoints} pts</span></span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                      <div className="bg-red-50 rounded-lg py-1"><b className="block text-base text-red-700">{r.criticalEntries}</b>em Crítico</div>
                      <div className="bg-amber-50 rounded-lg py-1"><b className="block text-base text-amber-700">{r.attentionEntries}</b>em Atenção</div>
                      <div className="bg-emerald-50 rounded-lg py-1"><b className="block text-base text-emerald-700">{r.recoveries}</b>ao Normal</div>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="px-3 border-t border-gray-100">
              <Pagination page={rankingPage} totalPages={rankingTotalPages} total={rows.length} pageSize={RANKING_PAGE_SIZE} onPageChange={setRankingPage} />
            </div>
          </>
        )}
      </div>

      {/* Linha do tempo */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-5 pt-5 pb-3 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div>
            <h3 className="font-bold text-gray-900 text-base">Linha do tempo de mudanças</h3>
            <p className="text-xs text-gray-500">Toda alteração de pontos ou de farol, da mais recente para a mais antiga.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 lg:w-[28rem]">
            <select aria-label="Filtrar por farol resultante" value={toFarol} onChange={(e) => { setToFarol(e.target.value as FarolLevel | ""); setEventsPage(1); }} className={input}>
              <option value="">Qualquer farol</option>
              <option value="CRITICO">Ficou Crítico</option>
              <option value="ATENCAO">Ficou em Atenção</option>
              <option value="NORMAL">Voltou ao Normal</option>
            </select>
            <select aria-label="Filtrar por motivo" value={reason} onChange={(e) => { setReason(e.target.value as FarolReason | ""); setEventsPage(1); }} className={input}>
              <option value="">Qualquer motivo</option>
              {Object.entries(FAROL_REASON_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </div>
        {events.isLoading ? (
          <p className="px-5 pb-5 text-xs text-gray-400">Carregando...</p>
        ) : (events.data?.data.length ?? 0) === 0 ? (
          <p className="px-5 pb-5 text-xs text-gray-400 italic">Nenhuma mudança encontrada.</p>
        ) : (
          <>
            <ul className="divide-y divide-gray-100 text-xs">
              {events.data!.data.map((e) => (
                <li key={e.id} className="px-5 py-3 grid grid-cols-1 lg:grid-cols-12 gap-1.5 lg:gap-4 lg:items-center">
                  <span className="lg:col-span-2 text-gray-500 whitespace-nowrap">{formatDateTime(e.occurredAt)}</span>
                  <button type="button" onClick={() => navigate(`/condutores/${e.driver.id}`)} className="lg:col-span-3 text-left font-bold text-gray-900 hover:underline truncate">
                    {e.driver.name}
                    {e.driver.status === "DESLIGADO" && <span className="ml-1.5 font-normal text-gray-400">(desligado)</span>}
                  </button>
                  <span className="lg:col-span-4"><FarolChange from={e.fromFarol} to={e.toFarol} fromPoints={e.fromPoints} toPoints={e.toPoints} /></span>
                  <span className="lg:col-span-3 text-gray-600 lg:text-right">
                    {FAROL_REASON_LABEL[e.reason]}
                    {(e.deviationCode || e.reconstructed) && (
                      <span className="block text-[11px] text-gray-400">
                        {e.deviationCode && <span className="font-mono">{e.deviationCode}</span>}
                        {e.deviationCode && e.reconstructed && " · "}
                        {e.reconstructed && <span title="Recalculado a partir das datas dos desvios já existentes">reconstruído</span>}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <div className="px-3 border-t border-gray-100">
              <Pagination page={events.data!.page} totalPages={events.data!.totalPages} total={events.data!.total} pageSize={events.data!.pageSize} onPageChange={setEventsPage} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
