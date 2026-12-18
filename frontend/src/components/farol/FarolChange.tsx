import { ArrowRight } from "lucide-react";
import { FarolLevel } from "../../types";
import { FAROL_BADGE_CLASS, FAROL_LEVEL_TO_FAROL } from "../../utils/labels";

// Selo compacto de farol (o FarolBadge padrão é grande demais para linhas de histórico).
export function FarolPill({ level, className = "" }: { level: FarolLevel; className?: string }) {
  const farol = FAROL_LEVEL_TO_FAROL[level];
  return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${FAROL_BADGE_CLASS[farol]} ${className}`}>{farol}</span>;
}

// "Atenção → Crítico · 6 → 12 pts". Se o farol não mudou, mostra só a variação de pontos.
export function FarolChange({ from, to, fromPoints, toPoints }: { from: FarolLevel; to: FarolLevel; fromPoints: number; toPoints: number }) {
  const diff = toPoints - fromPoints;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {from !== to ? (
        <>
          <FarolPill level={from} className="opacity-60" />
          <ArrowRight className="w-3.5 h-3.5 text-gray-400" aria-label="para" />
          <FarolPill level={to} />
        </>
      ) : (
        <FarolPill level={to} />
      )}
      <span className="text-[11px] text-gray-500 whitespace-nowrap">
        {fromPoints} → <b className="text-gray-800">{toPoints} pts</b>{" "}
        <span className={diff > 0 ? "text-red-600 font-semibold" : "text-emerald-600 font-semibold"}>({diff > 0 ? `+${diff}` : diff})</span>
      </span>
    </span>
  );
}
