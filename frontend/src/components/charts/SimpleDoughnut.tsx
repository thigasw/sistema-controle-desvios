import { Doughnut } from "react-chartjs-2";

export function SimpleDoughnut({ labels, data, colors }: { labels: string[]; data: number[]; colors: string[] }) {
  const total = data.reduce((a, b) => a + b, 0);
  return (
    <Doughnut
      data={{ labels, datasets: [{ data, backgroundColor: colors, borderWidth: 2, borderColor: "#ffffff" }] }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
          datalabels: {
            color: "#ffffff",
            font: { size: 11, weight: "bold" },
            formatter: (v: number) => (v > 0 ? `${Math.round((v / total) * 100)}%` : ""),
          },
        },
      }}
    />
  );
}
