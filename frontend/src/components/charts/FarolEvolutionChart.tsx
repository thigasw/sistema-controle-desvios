import { Line } from "react-chartjs-2";
import { FarolEvent, FarolLevel } from "../../types";
import { formatEventDate } from "../../utils/labels";

const LEVEL_COLOR: Record<FarolLevel, string> = { NORMAL: "#10b981", ATENCAO: "#f59e0b", CRITICO: "#ef4444" };

// Evolução da pontuação pendente do condutor ao longo do tempo (degraus: a pontuação muda de uma
// vez a cada evento), com as linhas dos limiares de Atenção e Crítico.
export function FarolEvolutionChart({ events, attention, critical }: { events: FarolEvent[]; attention?: number; critical?: number }) {
  const points = [0, ...events.map((e) => e.toPoints)];
  const labels = ["Início", ...events.map((e) => formatEventDate(e.occurredAt))];
  const colors = ["#10b981", ...events.map((e) => LEVEL_COLOR[e.toFarol])];
  const flat = (v: number | undefined) => labels.map(() => v ?? null);

  return (
    <Line
      data={{
        labels,
        datasets: [
          {
            label: "Pontos pendentes",
            data: points,
            stepped: "before",
            borderColor: "#0b2343",
            backgroundColor: "rgba(11,35,67,0.08)",
            fill: true,
            borderWidth: 2,
            pointRadius: 4,
            pointBackgroundColor: colors,
            pointBorderColor: colors,
            datalabels: { display: false },
          },
          {
            label: "Limiar Crítico",
            data: flat(critical),
            borderColor: "#ef4444",
            borderDash: [6, 4],
            borderWidth: 1.5,
            pointRadius: 0,
            datalabels: { display: false },
          },
          {
            label: "Limiar Atenção",
            data: flat(attention),
            borderColor: "#f59e0b",
            borderDash: [6, 4],
            borderWidth: 1.5,
            pointRadius: 0,
            datalabels: { display: false },
          },
        ],
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } }, datalabels: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8, font: { size: 10 } } },
          y: { beginAtZero: true, grid: { color: "#f1f5f9" }, ticks: { precision: 0 } },
        },
      }}
    />
  );
}
