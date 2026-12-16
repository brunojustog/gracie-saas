/**
 * Resumo diário do Quadro do Vitor enviado por WhatsApp (v1.1-BH).
 *
 * Disparado pelo cron `/api/cron/daily-quadro` às 22h (America/Sao_Paulo).
 * Pra cada tenant com `dailyReportPhones` e WuzAPI configurados: monta um
 * digest do DIA (sem valores em R$) + o link público do Quadro e envia.
 */
import { randomUUID } from "crypto";

import { endOfDay, format, startOfDay, startOfMonth, subDays } from "date-fns";
import { ptBR } from "date-fns/locale";

import { prisma } from "@/lib/prisma";
import { sendText } from "@/server/wuzapi";

/** Contadores de um intervalo [from, to] (fuso do container = SP). */
export async function getRangeDigest(tenantId: string, from: Date, to: Date) {
  const live = { lead: { deletedAt: null } };
  const [
    matriculas,
    cancelPorSolicitacao,
    cancelDireto,
    experimentais,
    compareceram,
    avulsas,
    ativos,
    pausados,
  ] = await Promise.all([
      prisma.enrollment.count({
        where: { tenantId, ...live, enrolledAt: { gte: from, lte: to } },
      }),
      // v1.2-AU: conta o cancelamento UMA vez, na data da SOLICITAÇÃO (quando
      // houve) — mesma lógica do drill-down. Efetivar depois (pagar taxa /
      // cancelar recorrência) NÃO reconta. Quem tem solicitação no período:
      prisma.enrollment.count({
        where: {
          tenantId,
          ...live,
          status: { in: ["CANCEL_REQUESTED", "CANCELED", "JUDICIAL"] },
          cancelRequestedAt: { gte: from, lte: to },
        },
      }),
      // Cancelamento DIRETO (sem solicitação prévia) — conta na efetivação.
      prisma.enrollment.count({
        where: {
          tenantId,
          ...live,
          status: { in: ["CANCELED", "JUDICIAL"] },
          cancelRequestedAt: null,
          canceledAt: { gte: from, lte: to },
        },
      }),
      // v1.1-BQ: experimentais sem leads excluídos — alinha com o Quadro.
      prisma.experimentalClass.count({
        where: {
          tenantId,
          ...live,
          status: { not: "CANCELED" },
          scheduledDate: { gte: from, lte: to },
        },
      }),
      // v1.1-BM: compareceram = PESSOAS únicas (não conta 2x quem voltou).
      prisma.experimentalClass
        .findMany({
          where: {
            tenantId,
            ...live,
            status: "ATTENDED",
            scheduledDate: { gte: from, lte: to },
          },
          select: { leadId: true },
          distinct: ["leadId"],
        })
        .then((r) => r.length),
      prisma.looseClass.count({
        where: { tenantId, classDate: { gte: from, lte: to } },
      }),
      // Ativos no FIM do intervalo (ponto-no-tempo). v1.1-BN: quem solicitou
      // cancelamento até `to` já saiu da base (parou de cobrar).
      // v1.2-CH: exclui Pausado (congelamento sem receita) pra bater com o
      // total de alunos do Quadro/relatório (getEnrollmentStatusCounts).
      prisma.enrollment.count({
        where: {
          tenantId,
          ...live,
          enrolledAt: { lte: to },
          OR: [{ canceledAt: null }, { canceledAt: { gt: to } }],
          NOT: [
            { status: "CANCEL_REQUESTED", cancelRequestedAt: { lte: to } },
            { AND: [{ suspendedAt: { not: null } }, { frozenKind: "PAUSADO" }] },
          ],
        },
      }),
      // v76: PAUSADOS no fim do intervalo (ponto-no-tempo) = exatamente o
      // subconjunto que a query de `ativos` acima EXCLUI (congelado sem
      // receita). Expor esse número torna legível por que "Ativos" sobe/desce
      // sem matrícula nem cancelamento: pausa e reativação não têm coluna
      // própria. Base "bruta" ≈ ativos + pausados (fecha com matríc − cancel).
      prisma.enrollment.count({
        where: {
          tenantId,
          ...live,
          status: "ACTIVE",
          frozenKind: "PAUSADO",
          suspendedAt: { not: null, lte: to },
          enrolledAt: { lte: to },
          OR: [{ canceledAt: null }, { canceledAt: { gt: to } }],
        },
      }),
    ]);
  return {
    matriculas,
    cancelamentos: cancelPorSolicitacao + cancelDireto,
    experimentais,
    compareceram,
    avulsas,
    ativos,
    pausados,
  };
}

/** Contadores do dia corrente. */
export async function getDailyDigest(tenantId: string, now: Date = new Date()) {
  const d = await getRangeDigest(tenantId, startOfDay(now), endOfDay(now));
  return {
    matriculasHoje: d.matriculas,
    cancelamentosHoje: d.cancelamentos,
    experimentaisHoje: d.experimentais,
    compareceramHoje: d.compareceram,
    avulsasHoje: d.avulsas,
    ativosTotal: d.ativos,
    pausadosTotal: d.pausados,
  };
}

/** Acumulado do mês corrente até `now`. */
export async function getMonthDigest(tenantId: string, now: Date = new Date()) {
  return getRangeDigest(tenantId, startOfMonth(now), now);
}

function buildMessage(
  tenantName: string,
  day: Awaited<ReturnType<typeof getDailyDigest>>,
  month: Awaited<ReturnType<typeof getMonthDigest>>,
  link: string,
  now: Date,
): string {
  return [
    `📊 *Quadro do dia — ${tenantName}*`,
    format(now, "EEEE, dd/MM/yyyy", { locale: ptBR }),
    "",
    "*Hoje:*",
    `✅ Matrículas: ${day.matriculasHoje}`,
    `❌ Cancelamentos: ${day.cancelamentosHoje}`,
    `🥋 Experimentais: ${day.experimentaisHoje} (${day.compareceramHoje} compareceram)`,
    `🎟️ Aulas avulsas: ${day.avulsasHoje}`,
    "",
    `*No mês (${format(now, "MMMM", { locale: ptBR })}):*`,
    `✅ Matrículas: ${month.matriculas}`,
    `❌ Cancelamentos: ${month.cancelamentos}`,
    `🥋 Experimentais: ${month.experimentais} (${month.compareceram} compareceram)`,
    `🎟️ Aulas avulsas: ${month.avulsas}`,
    "",
    `👥 Alunos ativos: ${day.ativosTotal}`,
    `⏸️ Pausados: ${day.pausadosTotal} (congelados sem receita — não entram em Ativos)`,
    "",
    "Ver o quadro completo (sem login):",
    link,
  ].join("\n");
}

export type DailyReportSummary = {
  tenants: number;
  sent: number;
  failed: number;
};

/**
 * Envia o resumo diário pra todos os tenants configurados. Idempotente o
 * suficiente pra rodar 1x/dia; se chamado mais vezes, reenvia (o cron controla
 * a frequência).
 */
export async function sendDailyQuadroReports(
  now: Date = new Date(),
): Promise<DailyReportSummary> {
  const baseUrl = (process.env.NEXTAUTH_URL ?? "").replace(/\/+$/, "");

  const tenants = await prisma.tenant.findMany({
    where: {
      active: true,
      wuzapiUrl: { not: null },
      wuzapiToken: { not: null },
      dailyReportPhones: { isEmpty: false },
    },
    select: {
      id: true,
      name: true,
      wuzapiUrl: true,
      wuzapiToken: true,
      publicQuadroToken: true,
      dailyReportPhones: true,
    },
  });

  let sent = 0;
  let failed = 0;

  for (const t of tenants) {
    // Garante um link público válido (gera se não existir).
    let token = t.publicQuadroToken;
    if (!token) {
      token = randomUUID().replace(/-/g, "");
      await prisma.tenant.update({
        where: { id: t.id },
        data: { publicQuadroToken: token },
      });
    }

    const [digest, month] = await Promise.all([
      getDailyDigest(t.id, now),
      getMonthDigest(t.id, now),
    ]);
    const link = `${baseUrl}/p/quadro/${token}`;
    const body = buildMessage(t.name, digest, month, link, now);
    const creds = { url: t.wuzapiUrl!, token: t.wuzapiToken! };

    for (const phone of t.dailyReportPhones) {
      const res = await sendText(creds, { phone, body });
      if (res.ok) sent++;
      else {
        failed++;
        console.error(
          `[daily-quadro] falha ao enviar pra ${phone} (${t.name}): ${res.message}`,
        );
      }
    }
  }

  return { tenants: tenants.length, sent, failed };
}

// ── Snapshots diários (v1.1-BJ) ─────────────────────────────────────────────

/** Grava (upsert) o snapshot do dia `now` pro tenant. */
export async function storeDailySnapshot(
  tenantId: string,
  now: Date = new Date(),
) {
  const d = await getDailyDigest(tenantId, now);
  const day = startOfDay(now);
  const fields = {
    matriculas: d.matriculasHoje,
    cancelamentos: d.cancelamentosHoje,
    experimentais: d.experimentaisHoje,
    compareceram: d.compareceramHoje,
    avulsas: d.avulsasHoje,
    ativos: d.ativosTotal,
    pausados: d.pausadosTotal,
  };
  await prisma.dailyReportSnapshot.upsert({
    where: { tenantId_day: { tenantId, day } },
    create: { tenantId, day, ...fields },
    update: fields,
  });
  return d;
}

/** Últimos `n` snapshots do tenant, do mais antigo pro mais novo (display). */
export async function getRecentSnapshots(tenantId: string, n = 7) {
  const rows = await prisma.dailyReportSnapshot.findMany({
    where: { tenantId },
    orderBy: { day: "desc" },
    take: n,
    select: {
      day: true,
      matriculas: true,
      cancelamentos: true,
      experimentais: true,
      compareceram: true,
      avulsas: true,
      ativos: true,
      pausados: true,
    },
  });
  return rows.reverse(); // mais antigo → mais novo (esquerda → direita)
}

export type DailySnapshot = Awaited<
  ReturnType<typeof getRecentSnapshots>
>[number];

/** Backfill dos últimos `days` dias (pra a faixa já aparecer cheia). */
export async function backfillSnapshots(
  tenantId: string,
  days = 7,
  now: Date = new Date(),
): Promise<number> {
  for (let i = 0; i < days; i++) {
    await storeDailySnapshot(tenantId, subDays(now, i));
  }
  return days;
}

/** Backfill dos últimos `days` dias pra TODOS os tenants ativos (seed). */
export async function backfillAllSnapshots(
  days = 7,
  now: Date = new Date(),
): Promise<{ tenants: number; days: number }> {
  const allTenants = await prisma.tenant.findMany({
    where: { active: true },
    select: { id: true },
  });
  for (const t of allTenants) {
    await backfillSnapshots(t.id, days, now);
  }
  return { tenants: allTenants.length, days };
}

/**
 * Rotina diária completa (cron 22h): grava snapshot de TODOS os tenants
 * ativos e envia o resumo pra quem tem WhatsApp configurado.
 */
export async function runDailyReports(now: Date = new Date()) {
  const allTenants = await prisma.tenant.findMany({
    where: { active: true },
    select: { id: true },
  });
  for (const t of allTenants) {
    await storeDailySnapshot(t.id, now);
  }
  const sendSummary = await sendDailyQuadroReports(now);
  return { snapshots: allTenants.length, ...sendSummary };
}
