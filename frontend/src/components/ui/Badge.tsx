import { DeviationStatus, Priority, Farol } from "../../types";
import { STATUS_LABEL, STATUS_BADGE_CLASS, PRIORITY_LABEL, PRIORITY_BADGE_CLASS, FAROL_BADGE_CLASS } from "../../utils/labels";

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
