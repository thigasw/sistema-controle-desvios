import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Role } from "../types";

// Segunda camada de proteção para rotas restritas a certos papéis (Parâmetros, Regras de SLA,
// Gestão de Usuários, Zona de Risco): o backend já recusa essas chamadas para quem não tem
// permissão, mas sem isso alguém poderia navegar direto pela URL e ver a tela montada (só
// falhando nas requisições). Redireciona antes para o painel.
export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}
