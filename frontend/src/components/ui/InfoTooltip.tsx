import { Info } from "lucide-react";

// Mini balão explicativo por hover/foco — usado junto de campos cujo efeito não é óbvio só pelo
// nome (ex: pesos e limiares do farol de criticidade em Regras de SLA/Farol).
export function InfoTooltip({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        className="text-gray-400 hover:text-brand-dark focus:text-brand-dark transition shrink-0"
        aria-label="Mais informações"
      >
        <Info className="w-3.5 h-3.5" />
      </button>
      <span className="invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition-opacity duration-150 absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-56">
        <span className="block bg-gray-900 text-white text-[11px] font-normal leading-snug normal-case tracking-normal rounded-xl px-3 py-2 shadow-xl">
          {text}
        </span>
        <span className="block w-2.5 h-2.5 bg-gray-900 rotate-45 absolute left-1/2 -translate-x-1/2 -bottom-1" />
      </span>
    </span>
  );
}
