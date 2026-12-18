import { NavLink } from "react-router-dom";
import { NAV_ITEMS } from "./navItems";
import { useAuth } from "../../context/AuthContext";

// Visível só em telas menores que `lg` — nessas larguras o Sidebar fica escondido
// (ver Sidebar.tsx) e esta barra horizontal assume a navegação principal.
export function NavTabs() {
  const { user } = useAuth();
  const items = NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role)));

  return (
    <nav id="mobile-nav" className="lg:hidden bg-white border-b border-gray-200 shadow-sm sticky top-16 sm:top-20 z-30">
      <div className="max-w-7xl mx-auto px-2 sm:px-6 flex space-x-1 sm:space-x-6 overflow-x-auto no-scrollbar">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            className={({ isActive }) =>
              `flex items-center space-x-2 py-3.5 px-3 sm:px-4 border-b-2 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? item.danger
                    ? "border-red-600 text-red-600"
                    : "border-brand-dark text-brand-dark"
                  : item.danger
                    ? "border-transparent text-red-500 hover:text-red-600 hover:border-red-200"
                    : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
              }`
            }
          >
            <item.icon className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
