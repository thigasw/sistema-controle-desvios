import { AccountMenu } from "./AccountMenu";

export function Header() {
  return (
    <header className="bg-brand-dark text-white shadow-md sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2">
        <div className="flex items-center space-x-3 sm:space-x-4 min-w-0">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center shadow-inner relative overflow-hidden shrink-0 bg-white/10">
            <img src="/logo.svg" alt="Logo" className="w-full h-full object-cover rounded-xl" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold tracking-wide text-white truncate">
              Controle de Desvios de Segurança
            </h1>
            <p className="text-[10px] sm:text-xs text-brand-lime font-medium uppercase tracking-wider truncate">
              Painel Gerencial &amp; Frota
            </p>
          </div>
        </div>

        <AccountMenu />
      </div>
    </header>
  );
}
