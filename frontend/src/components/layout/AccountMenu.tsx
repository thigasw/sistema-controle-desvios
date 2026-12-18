import { useEffect, useRef, useState } from "react";
import { ChevronDown, KeyRound, LogOut, UserCircle } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { ChangePasswordModal } from "../users/ChangePasswordModal";

const ROLE_LABEL: Record<string, string> = { ADMIN: "Administrador", GESTOR: "Gestor", OPERADOR: "Operador" };

export function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/10 transition"
      >
        <span className="hidden md:flex flex-col text-right">
          <span className="text-xs font-semibold text-white truncate max-w-[10rem]">{user?.name}</span>
          <span className="text-[11px] text-brand-lime">{user ? ROLE_LABEL[user.role] : ""}</span>
        </span>
        <span className="w-9 h-9 rounded-full bg-brand-darker border border-white/20 text-brand-lime flex items-center justify-center shrink-0">
          <UserCircle className="w-5 h-5" />
        </span>
        <ChevronDown className={`w-4 h-4 text-gray-300 transition-transform shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl shadow-xl border border-gray-100 py-2 text-gray-800 z-50">
          <div className="px-4 py-2.5 border-b border-gray-100">
            <p className="text-sm font-bold text-gray-900 truncate">{user?.name}</p>
            <p className="text-xs text-gray-500 truncate">{user?.email}</p>
            <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-light text-brand-dark">
              {user ? ROLE_LABEL[user.role] : ""}
            </span>
          </div>
          <button
            onClick={() => {
              setOpen(false);
              setPasswordModalOpen(true);
            }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
          >
            <KeyRound className="w-4 h-4 text-gray-400" /> Alterar Senha
          </button>
          <button
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition"
          >
            <LogOut className="w-4 h-4" /> Sair
          </button>
        </div>
      )}

      <ChangePasswordModal open={passwordModalOpen} onClose={() => setPasswordModalOpen(false)} />
    </div>
  );
}
