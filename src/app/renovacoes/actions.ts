"use server";

/**
 * v1.3-D: renovar uma matrícula anual. Empurra a renovação +1 termo do plano
 * (`renewedUntil`), registra no diário e, opcionalmente (ADM/gerente), reajusta
 * a mensalidade. Vendedora pode renovar mas não mexe no valor.
 */
import { addMonths, startOfDay } from "date-fns";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { findEnrollmentInScope } from "@/server/enrollments";
import { appendLeadNote } from "@/server/lead-notes";
import { roleAtLeast } from "@/server/rbac";
import { planTermMonths, renewalDateFor } from "@/server/renewals";
import { requireTenantUser } from "@/server/tenant";

const schema = z.object({
  enrollmentId: z.string().min(1),
  /** Reajuste opcional da mensalidade (só ADM/gerente aplica). */
  newMonthlyValue: z.number().positive().max(1_000_000).optional().nullable(),
});

type Result = { ok: true; renewedUntil: string } | { ok: false; error: string };

const fmt = (d: Date) => d.toLocaleDateString("pt-BR");

export async function renewEnrollment(input: unknown): Promise<Result> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "input inválido" };

  const { tenant, user, membership } = await requireTenantUser();
  const scoped = await findEnrollmentInScope(membership, parsed.data.enrollmentId);
  if (!scoped) return { ok: false, error: "matrícula não encontrada ou sem permissão" };
  if (scoped.status !== "ACTIVE") return { ok: false, error: "só dá pra renovar matrícula ativa" };

  const plan = await prisma.plan.findUnique({
    where: { id: scoped.planId },
    select: { name: true, durationMonths: true },
  });
  const term = plan ? planTermMonths(plan) : null;
  if (term == null || term <= 1) {
    return { ok: false, error: "esse plano não tem renovação anual (plano mensal/sem termo)" };
  }

  const today = startOfDay(new Date());
  const current = renewalDateFor(scoped, term, today);
  const newUntil = addMonths(current, term);

  // Reajuste de valor só pra ADM/gerente — vendedora renova mas não mexe no preço.
  const canSetValue = roleAtLeast(membership.role, "MANAGER");
  const newValue = canSetValue ? parsed.data.newMonthlyValue ?? null : null;

  await prisma.$transaction(async (tx) => {
    await tx.enrollment.update({
      where: { id: scoped.id },
      data: {
        renewedUntil: newUntil,
        lastRenewedAt: new Date(),
        ...(newValue != null ? { monthlyValue: newValue } : {}),
      },
    });
    await appendLeadNote(
      {
        tenantId: tenant.id,
        leadId: scoped.leadId,
        authorId: user.id,
        kind: "ENROLLMENT_RENEWED",
        body: `Renovação registrada — renovado até ${fmt(newUntil)}${newValue != null ? ` · nova mensalidade ${newValue.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : ""}`,
        metadata: {
          enrollmentId: scoped.id,
          renewedUntil: newUntil.toISOString(),
          ...(newValue != null ? { newMonthlyValue: newValue } : {}),
        },
      },
      tx,
    );
  });

  revalidatePath("/renovacoes");
  revalidatePath("/matriculas");
  return { ok: true, renewedUntil: newUntil.toISOString() };
}
