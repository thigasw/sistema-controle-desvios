import { useRef, useState } from "react";
import { Info } from "lucide-react";

type Align = "center" | "left" | "right";

const BALLOON_WIDTH = 224; // w-56
const MARGIN = 8;

// Mini balão explicativo por hover/foco — usado junto de campos cujo efeito não é óbvio só pelo
// nome (ex: pesos e limiares do farol de criticidade em Regras de SLA/Farol).
//
// O balão é centralizado no ícone, mas perto da borda da tela ele "encosta" no lado de dentro:
// centralizado ali, ele passava da largura da janela e fazia a página inteira rolar para o lado
// no celular (mesmo invisível, o balão ocupa espaço no layout).
export function InfoTooltip({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [align, setAlign] = useState<Align>("center");

  function place() {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const center = r.left + r.width / 2;
    if (center - BALLOON_WIDTH / 2 < MARGIN) setAlign("left");
    else if (center + BALLOON_WIDTH / 2 > window.innerWidth - MARGIN) setAlign("right");
    else setAlign("center");
  }

  const position = {
    center: "left-1/2 -translate-x-1/2",
    left: "left-0",
    right: "right-0",
  }[align];
  const arrow = {
    center: "left-1/2 -translate-x-1/2",
    left: "left-1",
    right: "right-1",
  }[align];

  return (
    <span ref={ref} className="group relative inline-flex" onMouseEnter={place} onFocus={place}>
      <button
        type="button"
        className="text-gray-400 hover:text-brand-dark focus:text-brand-dark transition shrink-0"
        aria-label="Mais informações"
      >
        <Info className="w-3.5 h-3.5" />
      </button>
      {/* Fechado: display none (não ocupa espaço). Aberto: posicionado conforme a borda da tela. */}
      <span className={`hidden group-hover:block group-focus-within:block absolute z-50 bottom-full mb-2 w-56 max-w-[calc(100vw-1rem)] ${position}`}>
        <span className="block bg-gray-900 text-white text-[11px] font-normal leading-snug normal-case tracking-normal rounded-xl px-3 py-2 shadow-xl">
          {text}
        </span>
        <span className={`block w-2.5 h-2.5 bg-gray-900 rotate-45 absolute -bottom-1 ${arrow}`} />
      </span>
    </span>
  );
}
