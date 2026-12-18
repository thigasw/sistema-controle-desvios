import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserCog, UserPlus, Edit, UserX, UserCheck } from "lucide-react";
import { listUsersRequest, updateUserRequest, deactivateUserRequest } from "../../api/auth";
import { useToast } from "../../context/ToastContext";
import { apiErrorMessage } from "../../api/client";
import { useConfirm } from "../../hooks/useConfirm";
import { useAuth } from "../../context/AuthContext";
import { UserFormModal } from "./UserFormModal";
import { ManagedUser } from "../../types";

const ROLE_LABEL: Record<string, string> = { ADMIN: "Administrador", GESTOR: "Gestor", OPERADOR: "Operador" };
const ROLE_BADGE: Record<string, string> = {
  ADMIN: "bg-brand-dark text-white",
  GESTOR: "bg-amber-100 text-amber-800",
  OPERADOR: "bg-gray-100 text-gray-700",
};

export function UsersManagement() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { confirm, dialog } = useConfirm();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedUser | null>(null);

  const { data: users = [] } = useQuery({ queryKey: ["users"], queryFn: listUsersRequest });

  async function handleToggleActive(u: ManagedUser) {
    if (u.active) {
      const ok = await confirm(`Remover o acesso de "${u.name}"? Ele(a) não conseguirá mais fazer login, mas o histórico de ações continua preservado.`);
      if (!ok) return;
      try {
        await deactivateUserRequest(u.id);
        showToast("Usuário removido (acesso desativado).");
      } catch (err) {
        showToast(apiErrorMessage(err, "Não foi possível remover este usuário."));
        return;
      }
    } else {
      await updateUserRequest(u.id, { active: true });
      showToast("Acesso do usuário reativado.");
    }
    await queryClient.invalidateQueries({ queryKey: ["users"] });
  }

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-bold text-gray-800 flex items-center gap-2 text-sm sm:text-base">
            <UserCog className="w-5 h-5 text-brand-dark" /> Gerenciar Usuários
          </h3>
          <p className="text-xs text-gray-500 mt-1">Exclusivo para administradores: adicionar, editar permissões e remover acesso de usuários.</p>
        </div>
        <button onClick={() => { setEditing(null); setFormOpen(true); }} className="bg-brand-dark hover:bg-brand-darker text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0">
          <UserPlus className="w-3.5 h-3.5" /> Novo Usuário
        </button>
      </div>

      {/* Em telas pequenas a tabela escondia Papel/Status/Ações fora da área visível, só alcançáveis
          arrastando pro lado sem nenhuma pista disso — aqui vira uma lista de cards empilhados. */}
      <div className="sm:hidden space-y-2">
        {users.map((u) => (
          <div key={u.id} className={`p-3 border border-gray-200 rounded-xl ${!u.active ? "opacity-50" : ""}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-gray-800 text-sm truncate">
                  {u.name} {u.id === currentUser?.sub && <span className="text-[10px] text-gray-400 font-normal">(você)</span>}
                </p>
                <p className="text-xs text-gray-500 truncate">{u.email}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => { setEditing(u); setFormOpen(true); }} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-600" title="Editar">
                  <Edit className="w-3.5 h-3.5" />
                </button>
                {u.id !== currentUser?.sub && (
                  <button onClick={() => handleToggleActive(u)} className={`p-1.5 rounded-lg ${u.active ? "hover:bg-red-50 text-red-600" : "hover:bg-emerald-50 text-emerald-600"}`} title={u.active ? "Remover acesso" : "Reativar acesso"}>
                    {u.active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${ROLE_BADGE[u.role]}`}>{ROLE_LABEL[u.role]}</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${u.active ? "bg-emerald-100 text-emerald-800" : "bg-gray-200 text-gray-600"}`}>
                {u.active ? "Ativo" : "Removido"}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="hidden sm:block overflow-x-auto border border-gray-200 rounded-xl">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-[11px] uppercase text-gray-500 font-semibold">
            <tr>
              <th className="py-2.5 px-3">Nome</th>
              <th className="py-2.5 px-3">E-mail</th>
              <th className="py-2.5 px-3">Papel</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {users.map((u) => (
              <tr key={u.id} className={!u.active ? "opacity-50" : ""}>
                <td className="py-2.5 px-3 font-semibold text-gray-800">
                  {u.name} {u.id === currentUser?.sub && <span className="text-[10px] text-gray-400 font-normal">(você)</span>}
                </td>
                <td className="py-2.5 px-3 text-gray-600">{u.email}</td>
                <td className="py-2.5 px-3">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${ROLE_BADGE[u.role]}`}>{ROLE_LABEL[u.role]}</span>
                </td>
                <td className="py-2.5 px-3">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${u.active ? "bg-emerald-100 text-emerald-800" : "bg-gray-200 text-gray-600"}`}>
                    {u.active ? "Ativo" : "Removido"}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button onClick={() => { setEditing(u); setFormOpen(true); }} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-600" title="Editar">
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    {u.id !== currentUser?.sub && (
                      <button onClick={() => handleToggleActive(u)} className={`p-1.5 rounded-lg ${u.active ? "hover:bg-red-50 text-red-600" : "hover:bg-emerald-50 text-emerald-600"}`} title={u.active ? "Remover acesso" : "Reativar acesso"}>
                        {u.active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <UserFormModal open={formOpen} onClose={() => setFormOpen(false)} user={editing} />
      {dialog}
    </div>
  );
}
