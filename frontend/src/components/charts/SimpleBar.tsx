import { Bar } from "react-chartjs-2";

export function SimpleBar({
  labels,
  data,
  color = "#b8cc00",
  horizontal = false,
}: {
  labels: string[];
  data: number[];
  color?: string;
  horizontal?: boolean;
}) {
  return (
    <Bar
      data={{ labels, datasets: [{ label: "Desvios", data, backgroundColor: color, borderRadius: 6 }] }}
      options={{
        indexAxis: horizontal ? "y" : "x",
        responsive: true,
        maintainAspectRatio: false,
        layout: horizontal ? { padding: { right: 24 } } : { padding: { top: 16 } },
        plugins: {
          legend: { display: false },
          datalabels: {
            anchor: "end",
            align: horizontal ? "end" : "top",
            color: "#374151",
            font: { size: 10, weight: "bold" },
            formatter: (v: number) => (v > 0 ? v : ""),
          },
        },
        scales: {
          x: { beginAtZero: true, ticks: { precision: 0 }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { precision: 0 }, grid: { display: false } },
        },
      }}
    />
  );
}
