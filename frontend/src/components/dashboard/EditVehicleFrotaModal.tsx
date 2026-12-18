import { FormEvent, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Modal } from "../ui/Modal";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { setVehicleFrota } from "../../api/vehicles";

export function EditVehicleFrotaModal({
  open,
  onClose,
  plate,
  currentFrota,
}: {
  open: boolean;
  onClose: () => void;
  plate: string;
  currentFrota?: string | null;
}) {
  const showToast = useToast();
  const queryClient = useQueryClient();
  const [frota, setFrota] = useState(currentFrota ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setFrota(currentFrota ?? "");
  }, [open, currentFrota]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await setVehicleFrota(plate, frota.trim() || null);
      await queryClient.invalidateQueries();
      showToast(`Frota do veículo ${plate} atualizada.`);
      onClose();
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível atualizar a frota."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Atribuir Frota — ${plate}`} maxWidth="max-w-sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Identificação de Frota</label>
          <input autoFocus value={frota} onChange={(e) => setFrota(e.target.value)} placeholder="Ex: Frota 12" className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
          <p className="text-[11px] text-gray-400 mt-1">Vale para este veículo (placa {plate}) em todos os desvios, passados e futuros.</p>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700">Cancelar</button>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white disabled:opacity-60">
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
