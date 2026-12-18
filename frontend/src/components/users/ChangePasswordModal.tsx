import { FormEvent, useState } from "react";
import { Modal } from "../ui/Modal";
import { changeOwnPasswordRequest } from "../../api/auth";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";

export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const showToast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  function reset() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast("A confirmação não bate com a nova senha.");
      return;
    }
    setSaving(true);
    try {
      await changeOwnPasswordRequest(currentPassword, newPassword);
      showToast("Senha alterada com sucesso!");
      reset();
      onClose();
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível alterar a senha."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Alterar Senha"
      maxWidth="max-w-sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Senha atual</label>
          <input required type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Nova senha</label>
          <input required type="password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Confirmar nova senha</label>
          <input required type="password" minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={() => { reset(); onClose(); }} className="px-4 py-2 rounded-xl text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700">Cancelar</button>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white disabled:opacity-60">{saving ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </Modal>
  );
}
