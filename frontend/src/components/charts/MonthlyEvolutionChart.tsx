import { Chart } from "react-chartjs-2";
import { DashboardData } from "../../types";

function monthLabel(ym: string) {
  const [y, m] = ym.split("-");
  const names = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${names[parseInt(m, 10) - 1]}/${y.slice(2)}`;
}

export function MonthlyEvolutionChart({ series }: { series: DashboardData["monthlySeries"] }) {
  return (
    <Chart
      type="bar"
      data={{
        labels: series.map((s) => monthLabel(s.month)),
        datasets: [
          {
            type: "line" as const,
            label: "% Reincidência",
            data: series.map((s) => s.reincPct),
            borderColor: "#b8cc00",
            backgroundColor: "#b8cc00",
            borderWidth: 2.5,
            pointRadius: 4,
            pointBackgroundColor: "#2d3714",
            tension: 0.3,
            yAxisID: "y1",
            datalabels: {
              align: "top",
              offset: 6,
              color: "#5c6b1f",
              backgroundColor: "rgba(255, 255, 255, 0.85)",
              borderRadius: 4,
              padding: { top: 1, bottom: 1, left: 4, right: 4 },
              font: { size: 10, weight: "bold" },
              formatter: (v: number) => `${Math.round(v)}%`,
            },
          },
          {
            type: "bar" as const,
            label: "Desvios",
            data: series.map((s) => s.count),
            backgroundColor: "#0b2343",
            borderRadius: 6,
            barPercentage: 0.55,
            yAxisID: "y",
            datalabels: {
              anchor: "end",
              align: "top",
              color: "#0b2343",
              font: { size: 10, weight: "bold" },
              formatter: (v: number) => (v > 0 ? v : ""),
            },
          },
        ],
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        layout: { padding: { top: 16 } },
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: {
          x: { grid: { display: false } },
          y: { type: "linear", position: "left", beginAtZero: true, grid: { display: false }, ticks: { precision: 0 } },
          y1: {
            type: "linear",
            position: "right",
            beginAtZero: true,
            max: 100,
            grid: { display: false },
            ticks: { callback: (v) => `${v}%` },
          },
        },
      }}
    />
  );
}
