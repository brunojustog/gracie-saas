import { describe, expect, it } from "vitest";

import {
  extractMarkerFromReferral,
  extractMarkerFromText,
} from "../attribution";

describe("extractMarkerFromText — ctwa", () => {
  it("extrai o código do texto real que o Meta injeta (markdown italic)", () => {
    const content =
      "📝 **Participar agora**\n\n\n_Enviado via Padrão CTWA_2f55a_\n\n_`Resposta enviada pelo celular`_";
    const m = extractMarkerFromText(content);
    expect(m).not.toBeNull();
    expect(m!.kind).toBe("ctwa");
    expect(m!.detail).toBe("CTWA_2f55a");
  });

  it("aceita variações de separador", () => {
    expect(extractMarkerFromText("veio via CTWA 2f55a")!.detail).toBe("CTWA_2f55a");
    expect(extractMarkerFromText("CTWA:kids01")!.detail).toBe("CTWA_kids01");
    expect(extractMarkerFromText("ctwa_abc-123")!.detail).toBe("CTWA_abc-123");
  });

  it("apara underscore/hífen de borda vindos da formatação", () => {
    expect(extractMarkerFromText("_CTWA_2f55a_")!.detail).toBe("CTWA_2f55a");
  });
});

describe("extractMarkerFromText — bio", () => {
  it("extrai a campanha do marcador [#campanha]", () => {
    const m = extractMarkerFromText("Olá! Vim pela bio 🙂 [#kids-promo]");
    expect(m).not.toBeNull();
    expect(m!.kind).toBe("bio");
    expect(m!.detail).toBe("bio:kids-promo");
  });

  it("normaliza pra minúsculas e aceita espaços dentro dos colchetes", () => {
    expect(extractMarkerFromText("texto [# Kids ]")!.detail).toBe("bio:kids");
  });
});

describe("extractMarkerFromText — precedência e ausência", () => {
  it("ctwa tem precedência sobre bio", () => {
    const m = extractMarkerFromText("CTWA_2f55a e também [#organico]");
    expect(m!.kind).toBe("ctwa");
    expect(m!.detail).toBe("CTWA_2f55a");
  });

  it("retorna null quando não há marcador", () => {
    expect(extractMarkerFromText("Oi, quero saber o valor das aulas")).toBeNull();
    expect(extractMarkerFromText("")).toBeNull();
    expect(extractMarkerFromText(null)).toBeNull();
    expect(extractMarkerFromText(undefined)).toBeNull();
  });

  it("não confunde um colchete comum com marcador de bio", () => {
    expect(extractMarkerFromText("preço [consulta]")).toBeNull();
  });
});

describe("extractMarkerFromReferral — WhatsApp Cloud (defensivo)", () => {
  it("usa o source_id do objeto referral quando presente", () => {
    const m = extractMarkerFromReferral({
      source_id: "120210000000",
      source_type: "ad",
      headline: "Turma Kids",
    });
    expect(m).not.toBeNull();
    expect(m!.kind).toBe("referral");
    expect(m!.detail).toBe("ad:120210000000");
    expect(m!.label).toContain("Turma Kids");
  });

  it("cai no ctwa_clid quando não há source_id", () => {
    expect(
      extractMarkerFromReferral({ ctwa_clid: "ARAbc123" })!.detail,
    ).toBe("ctwa_clid:ARAbc123");
  });

  it("retorna null para referral vazio ou ausente", () => {
    expect(extractMarkerFromReferral(null)).toBeNull();
    expect(extractMarkerFromReferral({})).toBeNull();
    expect(extractMarkerFromReferral({ source_id: "  " })).toBeNull();
  });
});
