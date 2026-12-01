import { describe, expect, it } from "vitest";

import { planTermMonths, renewalDateFor } from "@/server/renewals";

describe("planTermMonths", () => {
  it("usa durationMonths quando setado", () => {
    expect(planTermMonths({ durationMonths: 12, name: "Qualquer" })).toBe(12);
    expect(planTermMonths({ durationMonths: 6, name: "Plano anual" })).toBe(6);
  });
  it("infere pelo nome quando null", () => {
    expect(planTermMonths({ durationMonths: null, name: "Plano Aluno Fundador (anual)" })).toBe(12);
    expect(planTermMonths({ durationMonths: null, name: "Plano Mensal - Jiu Jitsu" })).toBe(1);
    expect(planTermMonths({ durationMonths: null, name: "Plano Fundadores" })).toBeNull();
  });
});

describe("renewalDateFor", () => {
  const today = new Date(2026, 11, 1);

  it("matrícula + termo quando nunca renovado", () => {
    const d = renewalDateFor(
      { enrolledAt: new Date(2026, 0, 5), renewedUntil: null, frozenDaysUsed: 0, suspendedAt: null },
      12,
      today,
    );
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 0, 5]);
  });

  it("soma dias congelados acumulados", () => {
    const d = renewalDateFor(
      { enrolledAt: new Date(2026, 0, 5), renewedUntil: null, frozenDaysUsed: 10, suspendedAt: null },
      12,
      today,
    );
    expect(d.getDate()).toBe(15);
  });

  it("renewedUntil tem prioridade", () => {
    const d = renewalDateFor(
      { enrolledAt: new Date(2025, 0, 5), renewedUntil: new Date(2027, 5, 10), frozenDaysUsed: 0, suspendedAt: null },
      12,
      today,
    );
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 5, 10]);
  });
});
