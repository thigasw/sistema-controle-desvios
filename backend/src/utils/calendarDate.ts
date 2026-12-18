// A data do desvio (occurredAt) é uma DATA DE CALENDÁRIO, não um instante: "18/12/2026" é 18/12 em
// qualquer fuso. Convenção do sistema: guardar sempre como meia-noite UTC e ler sempre com os
// getters UTC. Misturar com o fuso local (o servidor roda em America/Sao_Paulo, UTC-3) faz a data
// "voltar um dia" — 18/12 00:00 UTC é 17/12 21:00 em Brasília.

/** "2026-12-18" → 2026-12-18T00:00:00.000Z */
export function parseCalendarDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

/** Primeiro dia do mês "2026-12" → 2026-12-01T00:00:00.000Z */
export function parseCalendarMonth(value: string): Date {
  return new Date(`${value}-01T00:00:00Z`);
}

export function addUtcDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export function addUtcMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

/** "AAAA-MM" de uma data de calendário. */
export function calendarMonthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Dia de calendário de uma data de calendário (meia-noite UTC do mesmo dia). */
export function calendarDayOf(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** Dia de calendário LOCAL (fuso do servidor) de um instante — ex: "hoje" ou a hora em que foi fechado. */
export function localDayOf(instant: Date): number {
  return Date.UTC(instant.getFullYear(), instant.getMonth(), instant.getDate());
}
