/**
 * Link na bio com atribuição de campanha (v1.3-F).
 *
 * `GET /go/<slug>?c=<campanha>` resolve o tenant pelo slug, registra o clique
 * e redireciona (302) pro WhatsApp público do tenant com um texto
 * pré-preenchido terminando em `[#<campanha>]`. Quando o lead envia essa
 * mensagem, o webhook do Chatwoot captura o marcador e grava a campanha em
 * `Lead.originDetail` (ver src/server/attribution.ts).
 *
 * Campanha vem de `?c=`, ou dos parâmetros UTM clássicos (`utm_campaign`,
 * `utm_content`, `utm_source`), nessa ordem. Default: "bio".
 *
 * O slug vai na URL (não no Host) de propósito: o mesmo link funciona em
 * qualquer domínio do tenant (app.gbanaliafranco.com.br, bgaf.simplifica…).
 */
import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const DEFAULT_GREETING = "Olá! Vim pela bio do Instagram e quero saber mais 🙂";

/** Normaliza a campanha pra um token curto e seguro. */
function normalizeCampaign(raw: string | null): string {
  const t = (raw ?? "").trim().toLowerCase();
  const clean = t.replace(/[^a-z0-9._-]/g, "-").replace(/^[-.]+|[-.]+$/g, "");
  return clean.slice(0, 60) || "bio";
}

function notConfigured(): NextResponse {
  return new NextResponse(
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex">` +
      `<title>Link não configurado</title>` +
      `<body style="font-family:system-ui;max-width:28rem;margin:4rem auto;padding:0 1rem;color:#333">` +
      `<h1 style="font-size:1.1rem">Link ainda não configurado</h1>` +
      `<p>O número de WhatsApp deste link da bio não foi configurado. ` +
      `Configure em <strong>Configurações → Site e links da bio</strong>.</p></body>`,
    { status: 404, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const url = new URL(request.url);

  const tenant = await prisma.tenant.findUnique({
    where: { slug, active: true },
    select: { id: true, leadWhatsappNumber: true, bioGreeting: true },
  });
  if (!tenant) return notConfigured();

  const digits = (tenant.leadWhatsappNumber ?? "").replace(/\D/g, "");
  if (digits.length < 10) return notConfigured();

  const campaign = normalizeCampaign(
    url.searchParams.get("c") ??
      url.searchParams.get("utm_campaign") ??
      url.searchParams.get("utm_content") ??
      url.searchParams.get("utm_source"),
  );

  const greeting = (tenant.bioGreeting?.trim() || DEFAULT_GREETING).slice(0, 400);
  const text = `${greeting} [#${campaign}]`;
  const waUrl = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;

  // Registra o clique pra ter contagem por campanha (best-effort; não derruba
  // o redirect se o log falhar).
  try {
    await prisma.webhookLog.create({
      data: {
        tenantId: tenant.id,
        source: "biolink",
        eventType: campaign,
        payload: {
          campaign,
          referer: request.headers.get("referer") ?? null,
          userAgent: request.headers.get("user-agent") ?? null,
          at: new Date().toISOString(),
        },
        processed: true,
      },
    });
  } catch {
    // ignora — o redirect é o que importa
  }

  return NextResponse.redirect(new URL(waUrl), { status: 302 });
}
