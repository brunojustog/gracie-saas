/**
 * Atribuição de origem por anúncio (v1.3-F) — funções PURAS, sem Prisma.
 *
 * O funil de aquisição da academia é: anúncio/bio → WhatsApp → Chatwoot →
 * lead. O único gancho confiável de atribuição é um MARCADOR no texto da
 * primeira mensagem de entrada. Duas fontes produzem esse marcador:
 *
 *   1. ctwa (click-to-WhatsApp): o Meta injeta o marcador na mensagem quando
 *      o lead clica num anúncio que abre o WhatsApp. No provedor atual
 *      (Channel::Api / fzap, via NotificaMe) ele NÃO vem como objeto
 *      `referral` estruturado do WhatsApp Cloud — vem embutido no texto, ex.:
 *        "📝 **Participar agora**\n\n_Enviado via Padrão CTWA_2f55a_\n…"
 *      O "2f55a" é o código que a agência configura no anúncio.
 *
 *   2. link na bio: a rota de redirect `/go/<slug>` abre o WhatsApp com um
 *      texto pré-preenchido terminando em `[#<campanha>]`. Quando o lead
 *      envia, o marcador vem junto.
 *
 * Também suportamos (defensivo) o objeto `referral` do WhatsApp Cloud API,
 * caso a academia troque por um provedor oficial que o encaminhe.
 *
 * `originDetail` guarda um token curto e estável:
 *   - ctwa → "CTWA_2f55a"      (exatamente o rótulo que a agência pôs no anúncio)
 *   - bio  → "bio:kids-promo"
 *   - cloud referral → "ad:<source_id>"
 */

export type AdMarkerKind = "ctwa" | "bio" | "referral";

export type AdMarker = {
  kind: AdMarkerKind;
  /** Token curto gravado em Lead.originDetail. Ex.: "CTWA_2f55a", "bio:kids". */
  detail: string;
  /** Rótulo legível pra nota do diário. Ex.: "Anúncio CTWA (2f55a)". */
  label: string;
};

/**
 * ctwa embutido no texto. Aceita variações de separador ("CTWA_2f55a",
 * "CTWA 2f55a", "CTWA:2f55a") e ignora o `_` de markdown italic que envolve
 * o trecho. O código pode ter hífen/underscore internos ("kids_2f55a"), mas
 * underscores/hífens nas pontas são aparados (vêm da formatação).
 */
const CTWA_RE = /CTWA[\s_:=-]*([A-Za-z0-9][A-Za-z0-9_-]*)/i;

/** Marcador do link da bio: `[#campanha]`. Compacto e sem falso-positivo. */
const BIO_RE = /\[#\s*([A-Za-z0-9][A-Za-z0-9._-]{0,60})\s*\]/;

function trimEdges(s: string): string {
  return s.replace(/^[_\-.]+|[_\-.]+$/g, "");
}

/**
 * Extrai o marcador de anúncio do TEXTO de uma mensagem de entrada.
 * ctwa tem precedência sobre bio (tráfego pago é o dado mais valioso).
 * Retorna null quando não há marcador.
 */
export function extractMarkerFromText(
  content: string | null | undefined,
): AdMarker | null {
  if (!content) return null;

  const ctwa = CTWA_RE.exec(content);
  if (ctwa) {
    const code = trimEdges(ctwa[1] ?? "");
    if (code) {
      return {
        kind: "ctwa",
        detail: `CTWA_${code}`,
        label: `Anúncio clique-pra-WhatsApp (CTWA ${code})`,
      };
    }
  }

  const bio = BIO_RE.exec(content);
  if (bio) {
    const code = trimEdges(bio[1] ?? "").toLowerCase();
    if (code) {
      return {
        kind: "bio",
        detail: `bio:${code}`,
        label: `Link na bio — campanha "${code}"`,
      };
    }
  }

  return null;
}

/**
 * Extrai do objeto `referral` do WhatsApp Cloud API (quando presente no
 * payload). É defensivo: varre as chaves conhecidas e ignora valores vazios.
 */
export function extractMarkerFromReferral(
  referral:
    | {
        source_id?: string | null;
        source_url?: string | null;
        source_type?: string | null;
        headline?: string | null;
        ctwa_clid?: string | null;
      }
    | null
    | undefined,
): AdMarker | null {
  if (!referral || typeof referral !== "object") return null;
  const sourceId = referral.source_id?.trim();
  if (sourceId) {
    const headline = referral.headline?.trim();
    return {
      kind: "referral",
      detail: `ad:${sourceId}`,
      label: headline
        ? `Anúncio (id ${sourceId}) — "${headline}"`
        : `Anúncio (id ${sourceId})`,
    };
  }
  const clid = referral.ctwa_clid?.trim();
  if (clid) {
    return {
      kind: "referral",
      detail: `ctwa_clid:${clid.slice(0, 40)}`,
      label: "Anúncio clique-pra-WhatsApp (ctwa)",
    };
  }
  return null;
}

/**
 * Tag aplicada ao lead quando um marcador é detectado — dá um filtro visível
 * no kanban ("quem veio de anúncio/bio").
 */
export const AD_TAG = "Anúncio";
