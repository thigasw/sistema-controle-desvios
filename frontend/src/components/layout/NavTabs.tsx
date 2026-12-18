import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { NAV_ITEMS } from "./navItems";
import { useAuth } from "../../context/AuthContext";

// Visível só em telas menores que `lg` — nessas larguras o Sidebar fica escondido
// (ver Sidebar.tsx) e esta barra horizontal assume a navegação principal.
//
// No celular as abas não cabem na largura: a barra rola para o lado, centraliza a aba ativa e
// mostra um degradê no lado onde ainda há abas escondidas (antes elas eram simplesmente cortadas).
export function NavTabs() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const items = NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role)));
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const updateEdges = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const el = scroller.current;
    el?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ inline: "center", block: "nearest" });
    updateEdges();
  }, [pathname, updateEdges]);

  useEffect(() => {
    window.addEventListener("resize", updateEdges);
    return () => window.removeEventListener("resize", updateEdges);
  }, [updateEdges]);

  return (
    <nav id="mobile-nav" className="lg:hidden bg-white border-b border-gray-200 shadow-sm sticky top-16 sm:top-20 z-30">
      <div className="relative max-w-7xl mx-auto">
        <div ref={scroller} onScroll={updateEdges} className="px-2 sm:px-6 flex space-x-1 sm:space-x-6 overflow-x-auto no-scrollbar">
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
        {edges.left && <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-white to-transparent" />}
        {edges.right && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent" />}
      </div>
    </nav>
  );
}
