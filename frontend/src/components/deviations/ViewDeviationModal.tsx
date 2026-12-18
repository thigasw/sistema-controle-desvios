import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, AlarmClockOff, Clock, ExternalLink, FileCheck, Download } from "lucide-react";
import { Modal } from "../ui/Modal";
import { getDeviation, downloadDeviationFile, openDeviationFile, canPreviewFile } from "../../api/deviations";
import { StatusBadge, PriorityBadge } from "../ui/Badge";
import { formatDate } from "../../utils/labels";
import { Deviation } from "../../types";

export function ViewDeviationModal({
  open,
  onClose,
  deviationId,
  onEdit,
}: {
  open: boolean;
  onClose: () => void;
  deviationId: number | null;
  // Recebe o próprio desvio já carregado pelo modal — evita que quem chama precise procurá-lo numa
  // lista paginada (onde ele pode não estar na página atual, o que já causou um bug real).
  onEdit: (deviation: Deviation) => void;
}) {
  const { data: d } = useQuery({
    queryKey: ["deviation", deviationId],
    queryFn: () => getDeviation(deviationId as number),
    enabled: open && deviationId !== null,
  });

  if (!d) return null;

  const sla = d.sla!;
  const bannerClass =
    d.status === "FECHADO"
      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
      : sla.overdue
        ? "bg-red-50 text-red-800 border-red-200"
        : "bg-blue-50 text-blue-800 border-blue-200";

  return (
    <Modal open={open} onClose={onClose} title={`Desvio: ${d.code}`} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <StatusBadge status={d.status} />
          <PriorityBadge priority={d.priority} />
        </div>

        <h3 className="text-lg font-bold text-gray-900">{d.title}</h3>

        <div className={`rounded-xl p-3 text-xs font-semibold flex items-center justify-between border ${bannerClass}`}>
          {d.status === "FECHADO" ? (
            <span className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Tratativa concluída ({sla.onTime ? "dentro do SLA" : "fora do prazo"}).</span>
          ) : sla.overdue ? (
            <span className="flex items-center gap-1.5"><AlarmClockOff className="w-4 h-4" /> SLA vencido! Pendente há {sla.diffDays} dia(s).</span>
          ) : (
            <span className="flex items-center gap-1.5"><Clock className="w-4 h-4" /> Dentro do prazo ({sla.diffDays} dia(s) decorridos).</span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div><span className="text-gray-400 text-xs">Condutor</span><p className="font-semibold">{d.driver.name}</p></div>
          <div><span className="text-gray-400 text-xs">Placa</span><p className="font-mono font-semibold">{d.plate}{d.frota && <span className="text-gray-400 font-normal"> &bull; {d.frota}</span>}</p></div>
          <div><span className="text-gray-400 text-xs">Contrato</span><p className="font-semibold">{d.department.name}</p></div>
          <div><span className="text-gray-400 text-xs">Tipo</span><p className="font-semibold">{d.type.name}</p></div>
          <div><span className="text-gray-400 text-xs">Data</span><p className="font-semibold">{formatDate(d.occurredAt)}</p></div>
          <div><span className="text-gray-400 text-xs">Responsável</span><p className="font-semibold">{d.owner}</p></div>
          <div><span className="text-gray-400 text-xs">ID SAP</span><p className="font-mono font-semibold">{d.sapId || "—"}</p></div>
          <div><span className="text-gray-400 text-xs">Medida Aplicada</span><p className="font-semibold">{d.action?.name ?? "Não definida"}</p></div>
        </div>

        <div>
          <span className="text-gray-400 text-xs">Descrição</span>
          <p className="text-sm text-gray-700 mt-1">{d.description || "Nenhuma observação detalhada registrada."}</p>
        </div>

        <div>
          <span className="text-gray-400 text-xs block mb-2">Arquivos comprobatórios ({d.files.length})</span>
          {d.files.length === 0 && <p className="text-xs text-gray-400 italic">Nenhum arquivo anexado a esta tratativa.</p>}
          <div className="space-y-2">
            {d.files.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2 p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => openDeviationFile(d.id, f.id, f.originalName)}
                  title={canPreviewFile(f.originalName) ? "Abrir no navegador" : "Baixar (o navegador não exibe este tipo de arquivo)"}
                  className="flex items-center gap-2 min-w-0 text-left font-medium text-gray-800 hover:text-brand-dark hover:underline"
                >
                  <FileCheck className="w-4 h-4 text-brand-dark shrink-0" />
                  <span className="truncate">{f.originalName}</span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  {canPreviewFile(f.originalName) && (
                    <button onClick={() => openDeviationFile(d.id, f.id, f.originalName)} className="p-1.5 hover:bg-gray-200 rounded-lg text-brand-dark" title="Abrir no navegador" aria-label="Abrir no navegador"><ExternalLink className="w-3.5 h-3.5" /></button>
                  )}
                  <button onClick={() => downloadDeviationFile(d.id, f.id, f.originalName)} className="p-1.5 hover:bg-gray-200 rounded-lg text-gray-500" title="Baixar" aria-label="Baixar"><Download className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700">Fechar</button>
          <button onClick={() => onEdit(d)} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white">Editar / Tratativa</button>
        </div>
      </div>
    </Modal>
  );
}
