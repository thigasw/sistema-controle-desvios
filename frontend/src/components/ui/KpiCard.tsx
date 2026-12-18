import { ReactNode } from "react";

export function KpiCard({
  label,
  value,
  sub,
  accent = "border-t-brand-dark",
  valueClass = "text-gray-900",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  accent?: string;
  valueClass?: string;
}) {
  return (
    <div className={`bg-white p-4 rounded-2xl shadow-sm border border-gray-100 border-t-4 ${accent} text-center flex flex-col justify-between`}>
      <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">{label}</p>
      <h3 className={`text-2xl sm:text-3xl font-extrabold my-2 ${valueClass}`}>{value}</h3>
      {sub && <p className="text-[11px] text-gray-500">{sub}</p>}
    </div>
  );
}
