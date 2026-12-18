import { FormEvent, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Modal } from "../ui/Modal";
import { useParametersList } from "../../hooks/useParametersList";
import { useIdempotencyKey } from "../../hooks/useIdempotencyKey";
import { createDriver, updateDriver } from "../../api/drivers";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { Driver, DriverStatus } from "../../types";
import { todayIsoDate } from "../../utils/labels";

const STATUSES: { value: DriverStatus; label: string }[] = [
  { value: "ATIVO", label: "Ativo" },
  { value: "EM_RECICLAGEM", label: "Em Reciclagem" },
  { value: "AFASTADO", label: "Afastado" },
  { value: "INATIVO", label: "Inativo" },
  { value: "DESLIGADO", label: "Desligado" },
];

export function DriverFormModal({ open, onClose, driver }: { open: boolean; onClose: () => void; driver: Driver | null }) {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const departments = useParametersList("departments");
  const [form, setForm] = useState({ name: "", registration: "", departmentId: "", status: "ATIVO" as DriverStatus, dismissedAt: "" });
  const [saving, setSaving] = useState(false);
  const idempotency = useIdempotencyKey(open);

  useEffect(() => {
    if (!open) return;
    if (driver) {
      setForm({
        name: driver.name,
        registration: driver.registration,
        departmentId: driver.departmentId,
        status: driver.status,
        dismissedAt: driver.dismissedAt ? driver.dismissedAt.slice(0, 10) : "",
      });
    } else {
      setForm({ name: "", registration: "", departmentId: "", status: "ATIVO", dismissedAt: "" });
    }
  }, [open, driver]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = { ...form, dismissedAt: form.status === "DESLIGADO" ? form.dismissedAt || null : null };
    try {
      if (driver) {
        await updateDriver(driver.id, payload);
        showToast("Cadastro do condutor atualizado!");
      } else {
        await createDriver(payload, idempotency.current());
        showToast("Condutor cadastrado com sucesso!");
      }
      await queryClient.invalidateQueries();
      onClose();
    } catch (err) {
      idempotency.rotateIfRejected(err);
      showToast(apiErrorMessage(err, "Não foi possível salvar o condutor."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={driver ? "Editar Condutor" : "Cadastrar Condutor"} maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Nome Completo</label>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Matrícula (RE)</label>
          <input required value={form.registration} onChange={(e) => setForm({ ...form, registration: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Contrato / Operação</label>
          <select required value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
            <option value="">Selecione...</option>
            {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Status</label>
          <select
            value={form.status}
            onChange={(e) => {
              const status = e.target.value as DriverStatus;
              // Ao marcar como desligado, já sugere a data de hoje (pode ser alterada).
              setForm({ ...form, status, dismissedAt: status === "DESLIGADO" ? form.dismissedAt || todayIsoDate() : form.dismissedAt });
            }}
            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark"
          >
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        {form.status === "DESLIGADO" && (
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2">
            <label className="block text-xs font-semibold text-gray-600">Data do desligamento</label>
            <input
              type="date"
              required
              max={todayIsoDate()}
              value={form.dismissedAt}
              onChange={(e) => setForm({ ...form, dismissedAt: e.target.value })}
              className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-dark"
            />
            <p className="text-[11px] text-gray-500">O cadastro, os desvios e o histórico do condutor são mantidos. Ele continua aparecendo nos rankings, marcado como desligado.</p>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700">Cancelar</button>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white disabled:opacity-60">{saving ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </Modal>
  );
}
