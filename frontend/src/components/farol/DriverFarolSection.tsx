import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { getDriverFarolHistory } from "../../api/farolHistory";
import { FarolEvolutionChart } from "../charts/FarolEvolutionChart";
import { FarolChange } from "./FarolChange";
import { FAROL_REASON_LABEL, formatDateTime } from "../../utils/labels";
import { Settings } from "../../types";

const INITIAL_ROWS = 6;

// Seção "Evolução do Farol" na página de histórico do condutor.
export function DriverFarolSection({ driverId, driverName, settings }: { driverId: string; driverName: string; settings?: Settings }) {
  const [showAll, setShowAll] = useState(false);
  const { data: events = [], isLoading } = useQuery({ queryKey: ["farol-history", "driver", driverId], queryFn: () => getDriverFarolHistory(driverId) });

  const criticalEntries = events.filter((e) => e.toFarol === "CRITICO" && e.fromFarol !== "CRITICO").length;
  const attentionEntries = events.filter((e) => e.toFarol === "ATENCAO" && e.fromFarol === "NORMAL").length;
  const recoveries = events.filter((e) => e.toFarol === "NORMAL" && e.fromFarol !== "NORMAL").length;
  const peak = events.reduce((m, e) => Math.max(m, e.toPoints), 0);
  const newestFirst = [...events].reverse();
  const rows = showAll ? newestFirst : newestFirst.slice(0, INITIAL_ROWS);

  const counters = [
    { label: "Entradas em Crítico", value: criticalEntries, cls: criticalEntries >= 2 ? "text-red-600" : "text-gray-900" },
    { label: "Entradas em Atenção", value: attentionEntries, cls: "text-amber-600" },
    { label: "Voltou ao Normal", value: recoveries, cls: "text-emerald-600" },
    { label: "Pico de pontos", value: peak, cls: "text-gray-900" },
  ];

  return (
    <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-200 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-amber-400 pb-2">
        <h3 className="font-extrabold text-[#0b2343] text-sm sm:text-base uppercase tracking-wide flex items-center gap-2">
          <History className="w-4 h-4" /> Evolução do Farol
        </h3>
        <Link to={`/historico-farol?busca=${encodeURIComponent(driverName)}`} className="text-xs font-bold text-brand-dark hover:underline">
          Ver no Histórico de Farol →
        </Link>
      </div>

      {isLoading ? (
        <p className="text-xs text-gray-400">Carregando...</p>
      ) : events.length === 0 ? (
        <p className="text-xs text-gray-400 italic">Sem mudanças de farol registradas para este condutor.</p>
      ) : (
        <>
          {criticalEntries >= 2 && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              Reincidente: entrou em Crítico {criticalEntries} vezes.
            </p>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {counters.map((c) => (
              <div key={c.label} className="bg-gray-50 rounded-xl p-3 text-center">
                <span className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{c.label}</span>
                <span className={`text-xl font-extrabold ${c.cls}`}>{c.value}</span>
              </div>
            ))}
          </div>
          <div className="relative h-64">
            <FarolEvolutionChart events={events} attention={settings?.farolAtencaoThreshold} critical={settings?.farolCriticoThreshold} />
          </div>
          <ul className="divide-y divide-gray-100 text-xs">
            {rows.map((e) => (
              <li key={e.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
                <span className="text-gray-500 sm:w-36 shrink-0 whitespace-nowrap">{formatDateTime(e.occurredAt)}</span>
                <span className="flex-1 min-w-0">
                  <FarolChange from={e.fromFarol} to={e.toFarol} fromPoints={e.fromPoints} toPoints={e.toPoints} />
                </span>
                <span className="text-gray-600 sm:text-right">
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
          {events.length > INITIAL_ROWS && (
            <button type="button" onClick={() => setShowAll(!showAll)} className="text-xs font-bold text-brand-dark hover:underline">
              {showAll ? "Mostrar menos" : `Mostrar todas as ${events.length} mudanças`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
