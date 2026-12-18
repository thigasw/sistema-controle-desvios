import { DeviationStatus, DriverStatus, Priority, Farol } from "../../types";
import { STATUS_LABEL, STATUS_BADGE_CLASS, PRIORITY_LABEL, PRIORITY_BADGE_CLASS, FAROL_BADGE_CLASS, DRIVER_STATUS_LABEL, DRIVER_STATUS_BADGE_CLASS, dismissedLabel } from "../../utils/labels";

export function StatusBadge({ status }: { status: DeviationStatus }) {
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex ${STATUS_BADGE_CLASS[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold inline-flex ${PRIORITY_BADGE_CLASS[priority]}`}>
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function FarolBadge({ farol }: { farol: Farol }) {
  return (
    <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${FAROL_BADGE_CLASS[farol]}`}>
      {farol}
    </span>
  );
}

// Situação do condutor. Desligado mostra a data ("Desligado em 05/12/2026").
export function DriverStatusBadge({ status, dismissedAt, className = "" }: { status: DriverStatus; dismissedAt?: string | null; className?: string }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide inline-flex whitespace-nowrap ${DRIVER_STATUS_BADGE_CLASS[status]} ${className}`}>
      {status === "DESLIGADO" ? dismissedLabel(dismissedAt) : DRIVER_STATUS_LABEL[status]}
    </span>
  );
}
