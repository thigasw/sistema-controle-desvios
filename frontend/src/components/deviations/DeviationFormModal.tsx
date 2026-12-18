import { FormEvent, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Paperclip, Trash2, Download, FileCheck, UploadCloud, ExternalLink } from "lucide-react";
import { Modal } from "../ui/Modal";
import { useParametersList } from "../../hooks/useParametersList";
import { useIdempotencyKey } from "../../hooks/useIdempotencyKey";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { createDeviation, updateDeviation, uploadDeviationFiles, deleteDeviationFile, downloadDeviationFile, openDeviationFile, canPreviewFile } from "../../api/deviations";
import { listAllDrivers } from "../../api/drivers";
import { getVehicleFrota } from "../../api/vehicles";
import { suggestClassification, SuggestionResult } from "../../api/escalation";
import { useQuery } from "@tanstack/react-query";
import { Deviation, Priority, DeviationStatus } from "../../types";
import { formatBytes, PRIORITY_LABEL, todayIsoDate } from "../../utils/labels";

// Deriva as opções do mesmo PRIORITY_LABEL usado nos badges — evita manter o rótulo de cada
// gravidade duplicado em cada tela que tem um <select> de Gravidade.
const PRIORITIES = (Object.entries(PRIORITY_LABEL) as [Priority, string][]).map(([value, label]) => ({ value, label }));

const STATUSES: { value: DeviationStatus; label: string }[] = [
  { value: "ABERTO", label: "Aberto" },
  { value: "EM_TRATATIVA", label: "Em Tratativa" },
  { value: "FECHADO", label: "Fechado" },
];

export function DeviationFormModal({
  open,
  onClose,
  deviation,
  presetDriverId,
}: {
  open: boolean;
  onClose: () => void;
  deviation?: Deviation;
  presetDriverId?: string;
}) {
  const isEdit = Boolean(deviation);
  const showToast = useToast();
  const queryClient = useQueryClient();
  const departments = useParametersList("departments");
  const types = useParametersList("types");
  const actions = useParametersList("actions");
  const drivers = useQuery({ queryKey: ["drivers", "lite"], queryFn: listAllDrivers });
  const idempotency = useIdempotencyKey(open);

  const [form, setForm] = useState({
    title: "",
    description: "",
    plate: "",
    frota: "",
    sapId: "",
    owner: "",
    status: "ABERTO" as DeviationStatus,
    occurredAt: todayIsoDate(),
    driverId: "",
    departmentId: "",
    typeId: "",
  });
  // Gravidade e Medida/Tratativa não são mais campos do usuário: são sempre derivados da
  // classificação automática (Tipo de Desvio -> Gravidade padrão -> escada de escalonamento).
  // null = ainda não há classificação válida (tipo sem Gravidade padrão, ou Condutor/Tipo não
  // preenchidos) — nesse caso o registro fica bloqueado, a pedido do usuário.
  const [classification, setClassification] = useState<SuggestionResult | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [currentDeviationId, setCurrentDeviationId] = useState<number | null>(deviation?.id ?? null);
  const [existingFiles, setExistingFiles] = useState(deviation?.files ?? []);

  useEffect(() => {
    if (!open) return;
    if (deviation) {
      setForm({
        title: deviation.title,
        description: deviation.description ?? "",
        plate: deviation.plate,
        frota: deviation.frota ?? "",
        sapId: deviation.sapId ?? "",
        owner: deviation.owner,
        status: deviation.status,
        occurredAt: deviation.occurredAt.slice(0, 10),
        driverId: deviation.driverId,
        departmentId: deviation.departmentId,
        typeId: deviation.typeId,
      });
      // Trata a classificação já salva no registro como válida — editar outros campos (status,
      // descrição, anexos...) não deve exigir reclassificação. Só muda se o usuário trocar
      // Condutor/Tipo de propósito (aí sim o applySuggestion recalcula).
      setClassification({
        priority: deviation.priority,
        ordinal: 0,
        actionId: deviation.actionId ?? null,
        actionName: deviation.action?.name ?? null,
      });
      setExistingFiles(deviation.files);
      setCurrentDeviationId(deviation.id);
    } else {
      setForm((f) => ({ ...f, driverId: presetDriverId ?? "", occurredAt: todayIsoDate() }));
      setClassification(null);
      setExistingFiles([]);
      setCurrentDeviationId(null);
    }
    setPendingFiles([]);
  }, [open, deviation, presetDriverId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!classification) return; // botão Salvar já fica desabilitado nesse caso — defesa extra
    setSaving(true);
    try {
      // Manda actionId como "" quando não há Medida classificada (em vez de omitir o campo) —
      // senão o backend não tem como diferenciar "não mexeu" de "usuário limpou de propósito" e a
      // tratativa nunca conseguia voltar a "Nenhuma ainda" depois de ter uma medida definida.
      const payload = { ...form, priority: classification.priority, actionId: classification.actionId ?? "" };
      let savedId = currentDeviationId;
      if (currentDeviationId) {
        await updateDeviation(currentDeviationId, payload);
      } else {
        const created = await createDeviation(payload, idempotency.current());
        savedId = created.id;
        // Se o upload dos anexos falhar logo abaixo, a próxima tentativa de "Salvar" atualiza este
        // desvio e reenvia só os anexos — antes ela criava um segundo desvio idêntico.
        setCurrentDeviationId(created.id);
      }
      if (savedId && pendingFiles.length > 0) {
        await uploadDeviationFiles(savedId, pendingFiles);
      }
      await queryClient.invalidateQueries();
      showToast(isEdit ? "Desvio e tratativa atualizados com sucesso!" : "Novo desvio registrado com sucesso!");
      onClose();
    } catch (err) {
      idempotency.rotateIfRejected(err);
      showToast(apiErrorMessage(err, "Não foi possível salvar o desvio."));
    } finally {
      setSaving(false);
    }
  }

  // Se a placa já tem frota cadastrada (de um desvio anterior) e o campo Frota ainda está vazio,
  // preenche sozinho — o usuário só digita a frota uma vez por veículo, não a cada desvio novo.
  async function handlePlateBlur() {
    if (!form.plate || form.frota) return;
    try {
      const { frota } = await getVehicleFrota(form.plate);
      if (frota) setForm((f) => (f.frota ? f : { ...f, frota }));
    } catch {
      // consulta de conveniência — se falhar, o usuário ainda pode digitar a frota manualmente
    }
  }

  // Dispara ao trocar Condutor ou Tipo de Desvio: Gravidade e Medida não são mais escolhidas à mão,
  // vêm sempre daqui. Se o tipo não tiver Gravidade padrão configurada (ou faltar Condutor/Tipo), a
  // classificação fica nula e o registro do desvio é bloqueado (ver botão Salvar) até alguém
  // configurar a Gravidade padrão do tipo em Parâmetros. Na edição, exclui o próprio registro da
  // contagem de ocorrências (currentDeviationId).
  async function applySuggestion(driverId: string, typeId: string) {
    if (!driverId || !typeId) {
      setClassification(null);
      return;
    }
    try {
      const suggestion = await suggestClassification(driverId, typeId, currentDeviationId ?? undefined);
      setClassification(suggestion);
      if (suggestion) {
        const ordinalLabel = `${suggestion.ordinal}ª ocorrência`;
        showToast(
          suggestion.actionName
            ? `Classificação automática: ${PRIORITY_LABEL[suggestion.priority]} (${ordinalLabel}) → ${suggestion.actionName}`
            : `Gravidade classificada automaticamente: ${PRIORITY_LABEL[suggestion.priority]} (${ordinalLabel})`,
        );
      }
    } catch {
      setClassification(null);
    }
  }

  async function handleRemoveExistingFile(fileId: string) {
    if (!currentDeviationId) return;
    await deleteDeviationFile(currentDeviationId, fileId);
    setExistingFiles((prev) => prev.filter((f) => f.id !== fileId));
    await queryClient.invalidateQueries();
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? `Tratativa do Desvio: ${deviation?.code ?? ""}` : "Registrar Desvio de Segurança"} maxWidth="max-w-3xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-gray-600 mb-1">Título / Resumo</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Condutor</label>
            <select
              required
              value={form.driverId}
              onChange={(e) => {
                const driverId = e.target.value;
                setForm({ ...form, driverId });
                applySuggestion(driverId, form.typeId);
              }}
              className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark"
            >
              <option value="">Selecione...</option>
              {drivers.data?.filter((d) => d.status !== "DESLIGADO").map((d) => <option key={d.id} value={d.id}>{d.name} (RE: {d.registration})</option>)}
              {/* Desligados ficam separados no fim: ainda dá para registrar um desvio antigo deles. */}
              {drivers.data?.some((d) => d.status === "DESLIGADO") && (
                <optgroup label="Desligados">
                  {drivers.data.filter((d) => d.status === "DESLIGADO").map((d) => <option key={d.id} value={d.id}>{d.name} (RE: {d.registration}) — desligado</option>)}
                </optgroup>
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Placa</label>
            <input required value={form.plate} onChange={(e) => setForm({ ...form, plate: e.target.value.toUpperCase() })} onBlur={handlePlateBlur} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Frota</label>
            <input value={form.frota} onChange={(e) => setForm({ ...form, frota: e.target.value })} placeholder="Ex: Frota 12" className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Contrato / Operação</label>
            <select required value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
              <option value="">Selecione...</option>
              {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Tipo de Desvio</label>
            <select
              required
              value={form.typeId}
              onChange={(e) => {
                const typeId = e.target.value;
                setForm({ ...form, typeId });
                applySuggestion(form.driverId, typeId);
              }}
              className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark"
            >
              <option value="">Selecione...</option>
              {types.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>

          {form.typeId && !classification && (
            <div className="sm:col-span-2 bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
              {form.driverId
                ? "Este tipo de desvio ainda não tem Gravidade padrão configurada, então não é possível classificar automaticamente. Peça a um ADMIN/GESTOR para configurar em Parâmetros → Tipos de Desvio antes de registrar este desvio."
                : "Selecione um Condutor para classificar a Gravidade e a Medida/Tratativa automaticamente."}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Gravidade</label>
            <select disabled value={classification?.priority ?? ""} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 text-gray-700 cursor-not-allowed">
              <option value="">Não classificado</option>
              {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Status</label>
            <select required value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as DeviationStatus })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Data do Evento</label>
            <input required type="date" value={form.occurredAt} onChange={(e) => setForm({ ...form, occurredAt: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Medida / Tratativa</label>
            <select disabled value={classification?.actionId ?? ""} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-gray-50 text-gray-700 cursor-not-allowed">
              <option value="">{classification ? "Nenhuma definida (configure o escalonamento)" : "Nenhuma ainda"}</option>
              {actions.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Responsável</label>
            <input required value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">ID SAP</label>
            <input value={form.sapId} onChange={(e) => setForm({ ...form, sapId: e.target.value })} placeholder="Ex: 5000123456" className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-gray-600 mb-1">Descrição</label>
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          </div>
        </div>

        <div className="bg-gray-50/60 border border-gray-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-gray-600 uppercase tracking-wider flex items-center gap-1.5">
              <Paperclip className="w-3.5 h-3.5" /> Anexos / Evidências
            </p>
            <span className="text-[11px] font-semibold text-gray-400 bg-white px-2 py-0.5 rounded-full border border-gray-200">
              {existingFiles.length + pendingFiles.length} arquivo(s)
            </span>
          </div>

          {(existingFiles.length > 0 || pendingFiles.length > 0) && (
            <div className="space-y-2">
              {existingFiles.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-2 p-2.5 bg-white border border-gray-200 rounded-xl text-xs shadow-sm">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="p-1.5 bg-brand-light text-brand-dark rounded-lg shrink-0"><FileCheck className="w-3.5 h-3.5" /></span>
                    <span className="min-w-0">
                      <button
                        type="button"
                        onClick={() => currentDeviationId && openDeviationFile(currentDeviationId, f.id, f.originalName)}
                        title={canPreviewFile(f.originalName) ? "Abrir no navegador" : "Baixar (o navegador não exibe este tipo de arquivo)"}
                        className="block max-w-full text-left font-medium text-gray-800 truncate hover:text-brand-dark hover:underline"
                      >
                        {f.originalName}
                      </button>
                      <span className="block text-[10px] text-gray-400">{formatBytes(f.sizeBytes)}</span>
                    </span>
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {canPreviewFile(f.originalName) && (
                      <button type="button" onClick={() => currentDeviationId && openDeviationFile(currentDeviationId, f.id, f.originalName)} className="p-1.5 hover:bg-gray-100 rounded-lg text-brand-dark" title="Abrir no navegador" aria-label="Abrir no navegador"><ExternalLink className="w-3.5 h-3.5" /></button>
                    )}
                    <button type="button" onClick={() => currentDeviationId && downloadDeviationFile(currentDeviationId, f.id, f.originalName)} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-500" title="Baixar"><Download className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => handleRemoveExistingFile(f.id)} className="p-1.5 hover:bg-red-50 rounded-lg text-red-600" title="Remover"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
              {pendingFiles.map((f, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="p-1.5 bg-amber-100 text-amber-700 rounded-lg shrink-0"><Paperclip className="w-3.5 h-3.5" /></span>
                    <span className="min-w-0">
                      <span className="block font-medium text-gray-800 truncate">{f.name}</span>
                      <span className="block text-[10px] text-amber-600">{formatBytes(f.size)} &bull; será enviado ao salvar</span>
                    </span>
                  </span>
                  <button type="button" onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))} className="p-1.5 hover:bg-red-100 rounded-lg text-red-600 shrink-0" title="Remover"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          )}

          <label className="flex items-center justify-center gap-2.5 border-2 border-dashed border-gray-300 hover:border-brand-dark rounded-xl py-4 px-4 text-center cursor-pointer transition bg-white relative">
            <input
              type="file"
              multiple
              onChange={async (e) => {
                const files = Array.from(e.target.files ?? []);
                if (currentDeviationId) {
                  // uploadDeviationFiles devolve os registros criados — precisa entrar no estado
                  // local (existingFiles) na hora, já que invalidateQueries só atualiza as queries
                  // em cache, não esse estado próprio do modal (ele não está inscrito em nenhuma).
                  const created = await uploadDeviationFiles(currentDeviationId, files);
                  setExistingFiles((prev) => [...prev, ...created]);
                  queryClient.invalidateQueries();
                  showToast(`${files.length} arquivo(s) anexado(s) com sucesso!`);
                } else {
                  setPendingFiles((prev) => [...prev, ...files]);
                }
                e.target.value = "";
              }}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <UploadCloud className="w-5 h-5 text-brand-dark shrink-0" />
            <span className="text-xs font-semibold text-gray-600">Clique para anexar arquivos (fotos, PDFs, laudos...)</span>
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700">Cancelar</button>
          <button type="submit" disabled={saving || !classification} title={!classification ? "Classifique a Gravidade (Condutor + Tipo de Desvio com Gravidade padrão) para poder salvar" : undefined} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white disabled:opacity-60 disabled:cursor-not-allowed">
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
