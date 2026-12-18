import { FormEvent, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Modal } from "../ui/Modal";
import { useParametersList } from "../../hooks/useParametersList";
import { useIdempotencyKey } from "../../hooks/useIdempotencyKey";
import { createDriver, updateDriver } from "../../api/drivers";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { Driver, DriverStatus } from "../../types";

const STATUSES: { value: DriverStatus; label: string }[] = [
  { value: "ATIVO", label: "Ativo" },
  { value: "EM_RECICLAGEM", label: "Em Reciclagem" },
  { value: "AFASTADO", label: "Afastado" },
  { value: "INATIVO", label: "Inativo" },
];

export function DriverFormModal({ open, onClose, driver }: { open: boolean; onClose: () => void; driver: Driver | null }) {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const departments = useParametersList("departments");
  const [form, setForm] = useState({ name: "", registration: "", departmentId: "", status: "ATIVO" as DriverStatus });
  const [saving, setSaving] = useState(false);
  const idempotency = useIdempotencyKey(open);

  useEffect(() => {
    if (!open) return;
    if (driver) {
      setForm({ name: driver.name, registration: driver.registration, departmentId: driver.departmentId, status: driver.status });
    } else {
      setForm({ name: "", registration: "", departmentId: "", status: "ATIVO" });
    }
  }, [open, driver]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (driver) {
        await updateDriver(driver.id, form);
        showToast("Cadastro do condutor atualizado!");
      } else {
        await createDriver(form, idempotency.current());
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
          <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as DriverStatus })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700">Cancelar</button>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white disabled:opacity-60">{saving ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </Modal>
  );
}
