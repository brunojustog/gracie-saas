/**
 * v1.3-D: renovações anuais de matrícula.
 *
 * A data de renovação de uma matrícula ativa é:
 *   - `renewedUntil`, se já foi renovada pelo menos uma vez; senão
 *   - `enrolledAt + duração do plano (meses)` + dias congelados.
 *
 * Só entram planos com TERMO (anual/semestral/etc.) — mensal/recorrente não
 * tem renovação anual. A duração vem de `plan.durationMonths` (Config → Planos)
 * ou, se null, é inferida pelo nome (reusa `inferDurationMonths`).
 */
import type { TenantUser } from "@prisma/client";
import { addDays, addMonths, differenceInCalendarDays, startOfDay } from "date-fns";

import { prisma } from "@/lib/prisma";
import { inferDurationMonths } from "@/server/enrollments";

export type RenewalWindow = "overdue" | "30" | "60" | "90" | "all";

export type RenewalRow = {
  enrollmentId: string;
  leadId: string;
  leadName: string;
  phone: string | null;
  planName: string;
  sellerName: string | null;
  monthlyValue: number | null; // mascarado pra SELLER
  enrolledAt: Date;
  renewalDate: Date;
  daysUntil: number; // negativo = vencido
  monthsInGym: number;
  alreadyRenewed: boolean;
};

export type RenewalCounts = {
  overdue: number;
  d30: number;
  d60: number;
  d90: number;
  later: number;
};

/** Duração do termo do plano em meses (null = sem termo fixo, ex.: mensal). */
export function planTermMonths(plan: { durationMonths: number | null; name: string }): number | null {
  return plan.durationMonths ?? inferDurationMonths(plan.name);
}

/** Data da próxima renovação. `renewedUntil` manda; senão matrícula + termo + congelamento. */
export function renewalDateFor(
  e: { enrolledAt: Date; renewedUntil: Date | null; frozenDaysUsed: number; suspendedAt: Date | null },
  termMonths: number,
  today: Date,
): Date {
  if (e.renewedUntil) return startOfDay(e.renewedUntil);
  const base = addMonths(e.enrolledAt, termMonths);
  const inProgress = e.suspendedAt
    ? Math.max(0, differenceInCalendarDays(today, startOfDay(e.suspendedAt)))
    : 0;
  return startOfDay(addDays(base, e.frozenDaysUsed + inProgress));
}

export async function getRenewalsForTenant(
  membership: TenantUser,
  filters: { within?: RenewalWindow; planId?: string; sellerId?: string } = {},
): Promise<{ rows: RenewalRow[]; counts: RenewalCounts; totalAnnual: number }> {
  const rows = await prisma.enrollment.findMany({
    where: {
      tenantId: membership.tenantId,
      status: "ACTIVE",
      ...(filters.planId ? { planId: filters.planId } : {}),
      ...(filters.sellerId ? { lead: { assignedSellerId: filters.sellerId } } : {}),
    },
    select: {
      id: true,
      enrolledAt: true,
      renewedUntil: true,
      frozenDaysUsed: true,
      suspendedAt: true,
      monthlyValue: true,
      lead: {
        select: {
          id: true,
          name: true,
          phone: true,
          assignedSeller: { select: { id: true, name: true } },
        },
      },
      plan: { select: { id: true, name: true, durationMonths: true } },
    },
  });

  const today = startOfDay(new Date());
  const isSeller = membership.role === "SELLER";
  const within = filters.within ?? "90";
  const counts: RenewalCounts = { overdue: 0, d30: 0, d60: 0, d90: 0, later: 0 };
  const list: RenewalRow[] = [];
  let totalAnnual = 0;

  for (const r of rows) {
    const term = planTermMonths(r.plan);
    if (term == null || term <= 1) continue; // mensal/sem termo → fora das renovações
    totalAnnual++;

    const renewalDate = renewalDateFor(r, term, today);
    const daysUntil = differenceInCalendarDays(renewalDate, today);

    if (daysUntil < 0) counts.overdue++;
    else if (daysUntil <= 30) counts.d30++;
    else if (daysUntil <= 60) counts.d60++;
    else if (daysUntil <= 90) counts.d90++;
    else counts.later++;

    const inWindow =
      within === "all" ||
      (within === "overdue" && daysUntil < 0) ||
      (within === "30" && daysUntil <= 30) ||
      (within === "60" && daysUntil <= 60) ||
      (within === "90" && daysUntil <= 90);
    if (!inWindow) continue;

    list.push({
      enrollmentId: r.id,
      leadId: r.lead.id,
      leadName: r.lead.name,
      phone: r.lead.phone,
      planName: r.plan.name,
      sellerName: r.lead.assignedSeller?.name ?? null,
      monthlyValue: isSeller ? null : Number(r.monthlyValue),
      enrolledAt: r.enrolledAt,
      renewalDate,
      daysUntil,
      monthsInGym: Math.max(0, Math.round(differenceInCalendarDays(today, startOfDay(r.enrolledAt)) / 30)),
      alreadyRenewed: r.renewedUntil != null,
    });
  }

  list.sort((a, b) => a.renewalDate.getTime() - b.renewalDate.getTime());
  return { rows: list, counts, totalAnnual };
}
