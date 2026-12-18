import { NavLink } from "react-router-dom";
import { NAV_ITEMS } from "./navItems";
import { useAuth } from "../../context/AuthContext";

export function Sidebar() {
  const { user } = useAuth();
  const items = NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role)));

  return (
    // Este div "fantasma" reserva o espaço recolhido (w-16) no layout flex. A navbar de verdade
    // (abaixo) é absoluta e se expande por cima dele — mas como ele tem a classe `peer`, o
    // conteúdo principal (irmão dele em AppLayout) escuta esse hover via `peer-hover:` e desloca
    // sua margem para acompanhar a expansão, em vez de só ficar coberto.
    <div className="peer hidden lg:block w-16 shrink-0 sticky top-16 sm:top-20 h-[calc(100vh-4rem)] sm:h-[calc(100vh-5rem)]">
      <nav
        id="sidebar-nav"
        className="group absolute inset-y-0 left-0 z-40 w-16 hover:w-64 focus-within:w-64 bg-brand-dark overflow-hidden flex flex-col p-2 space-y-1 shadow-xl transition-[width] duration-200 ease-out"
      >
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            title={item.label}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.25 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                isActive
                  ? item.danger
                    ? "bg-red-500/90 text-white"
                    : "bg-brand-lime text-brand-darker"
                  : item.danger
                    ? "text-red-300/90 hover:bg-white/5 hover:text-red-200"
                    : "text-gray-200 hover:bg-white/10 hover:text-white"
              }`
            }
          >
            <item.icon className="w-5 h-5 shrink-0" />
            <span className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150">
              {item.label}
            </span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
