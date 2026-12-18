import { Line } from "react-chartjs-2";
import { DashboardData } from "../../types";

function monthLabel(ym: string) {
  const [y, m] = ym.split("-");
  const names = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${names[parseInt(m, 10) - 1]}/${y.slice(2)}`;
}

export function SlaTrendChart({ series }: { series: DashboardData["monthlySeries"] }) {
  return (
    <Line
      data={{
        labels: series.map((s) => monthLabel(s.month)),
        datasets: [
          {
            label: "% Tratativas Concluídas",
            data: series.map((s) => s.closedPct),
            borderColor: "#0b2343",
            backgroundColor: "#0b2343",
            borderWidth: 2.5,
            pointRadius: 4,
            tension: 0.25,
            datalabels: {
              align: "top",
              offset: 6,
              color: "#0b2343",
              font: { size: 10, weight: "bold" },
              formatter: (v: number) => `${Math.round(v)}%`,
            },
          },
          {
            label: "% Concluídas no Prazo (SLA)",
            data: series.map((s) => s.slaPct),
            borderColor: "#b8cc00",
            backgroundColor: "#b8cc00",
            borderWidth: 2.5,
            pointRadius: 4,
            tension: 0.25,
            datalabels: {
              align: "bottom",
              offset: 6,
              color: "#8a9900",
              font: { size: 10, weight: "bold" },
              formatter: (v: number) => `${Math.round(v)}%`,
            },
          },
        ],
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        layout: { padding: { top: 16, bottom: 10 } },
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: { x: { grid: { display: false } }, y: { beginAtZero: true, max: 105, grid: { display: false }, ticks: { callback: (v) => (Number(v) <= 100 ? `${v}%` : "") } } },
      }}
    />
  );
}
