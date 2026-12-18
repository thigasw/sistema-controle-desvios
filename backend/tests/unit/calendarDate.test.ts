import { describe, it, expect } from "vitest";
import { addUtcDays, addUtcMonths, calendarMonthKey, parseCalendarDate, parseCalendarMonth } from "../../src/utils/calendarDate";

// Regressão: datas "voltavam um dia" porque eram gravadas como meia-noite UTC e lidas no fuso local.
describe("calendarDate", () => {
  it("guarda a data como meia-noite UTC do mesmo dia, em qualquer fuso", () => {
    expect(parseCalendarDate("2026-12-18").toISOString()).toBe("2026-12-18T00:00:00.000Z");
  });

  it("chave do mês usa UTC: 1º do mês não cai no mês anterior", () => {
    expect(calendarMonthKey(parseCalendarDate("2026-12-01"))).toBe("2026-12");
    expect(calendarMonthKey(parseCalendarDate("2026-01-01"))).toBe("2026-01");
  });

  it("intervalos inclusivos: dia seguinte e mês seguinte sem depender do fuso", () => {
    expect(addUtcDays(parseCalendarDate("2026-12-31"), 1).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(addUtcMonths(parseCalendarMonth("2026-12"), 1).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});
