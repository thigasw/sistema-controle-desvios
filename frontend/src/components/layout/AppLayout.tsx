import { Outlet } from "react-router-dom";
import { Header } from "./Header";
import { NavTabs } from "./NavTabs";
import { Sidebar } from "./Sidebar";

export function AppLayout() {
  return (
    <div className="bg-gray-50 text-gray-800 antialiased min-h-screen flex flex-col">
      <Header />
      <div className="flex flex-1 w-full items-start">
        <Sidebar />
        <div className="flex-1 min-w-0 flex flex-col transition-[margin] duration-200 ease-out lg:peer-hover:ml-48 lg:peer-focus-within:ml-48">
          <NavTabs />
          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            <Outlet />
          </main>
          <footer className="bg-white border-t border-gray-200 mt-12 py-6 px-4 text-center text-xs text-gray-500">
            <p>&copy; {new Date().getFullYear()} • Sistema de Controle de Desvios de Segurança e Gestão de Condutores.</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
