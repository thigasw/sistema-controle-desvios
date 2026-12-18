import { FormEvent, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Modal } from "../ui/Modal";
import { createUserRequest, updateUserRequest } from "../../api/auth";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { ManagedUser, Role } from "../../types";

const ROLES: { value: Role; label: string; description: string }[] = [
  { value: "OPERADOR", label: "Operador", description: "Uso normal: cadastra/edita desvios e condutores." },
  { value: "GESTOR", label: "Gestor", description: "Tudo do Operador + editar parâmetros e regras de SLA/farol." },
  { value: "ADMIN", label: "Administrador (superadmin)", description: "Tudo do Gestor + gerenciar usuários e resetar dados." },
];

export function UserFormModal({ open, onClose, user }: { open: boolean; onClose: () => void; user: ManagedUser | null }) {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const isEdit = Boolean(user);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "OPERADOR" as Role });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (user) {
      setForm({ name: user.name, email: user.email, password: "", role: user.role });
    } else {
      setForm({ name: "", email: "", password: "", role: "OPERADOR" });
    }
  }, [open, user]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (user) {
        await updateUserRequest(user.id, {
          name: form.name,
          role: form.role,
          password: form.password || undefined,
        });
        showToast("Usuário atualizado com sucesso!");
      } else {
        await createUserRequest(form);
        showToast("Usuário cadastrado com sucesso!");
      }
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      onClose();
    } catch (err) {
      showToast(apiErrorMessage(err, "Não foi possível salvar o usuário."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? "Editar Usuário" : "Novo Usuário"} maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Nome</label>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">E-mail</label>
          <input required type="email" disabled={isEdit} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark disabled:bg-gray-100 disabled:text-gray-500" />
          {isEdit && <p className="text-[11px] text-gray-400 mt-1">O e-mail de login não pode ser alterado.</p>}
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">{isEdit ? "Nova senha (opcional)" : "Senha"}</label>
          <input required={!isEdit} type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={isEdit ? "Deixe em branco para manter a atual" : ""} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1">Papel / Permissão</label>
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-dark">
            {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <p className="text-[11px] text-gray-400 mt-1">{ROLES.find((r) => r.value === form.role)?.description}</p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700">Cancelar</button>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white disabled:opacity-60">{saving ? "Salvando..." : "Salvar"}</button>
        </div>
      </form>
    </Modal>
  );
}
