import { LayoutDashboard, ClipboardList, Users, History, Sliders, SlidersHorizontal, UserCog, AlertTriangle, LucideIcon } from "lucide-react";
import { Role } from "../../types";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  // Se omitido, o item aparece para qualquer papel. Operador só vê Painel/Desvios/Condutores.
  roles?: Role[];
  danger?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Painel Gerencial", icon: LayoutDashboard },
  { to: "/desvios", label: "Desvios & Tratativas", icon: ClipboardList },
  { to: "/condutores", label: "Condutores", icon: Users },
  { to: "/historico-farol", label: "Histórico de Farol", icon: History },
  { to: "/parametros", label: "Parâmetros", icon: Sliders, roles: ["ADMIN", "GESTOR"] },
  { to: "/regras-sla", label: "Regras de SLA / Farol", icon: SlidersHorizontal, roles: ["ADMIN", "GESTOR"] },
  { to: "/usuarios", label: "Gestão de Usuários", icon: UserCog, roles: ["ADMIN"] },
  { to: "/zona-risco", label: "Zona de Risco", icon: AlertTriangle, roles: ["ADMIN"], danger: true },
];
