"use client";

import { Copy, RefreshCw } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { generateSiteWebhookSecret, updateSiteWebhookConfig } from "./actions";

type Initial = {
  siteWebhookSecret: string;
  leadWhatsappNumber: string;
  bioGreeting: string;
};

export function SiteWebhookForm({
  tenantSlug,
  initial,
}: {
  tenantSlug: string;
  initial: Initial;
}) {
  const [secret, setSecret] = useState(initial.siteWebhookSecret);
  const [waNumber, setWaNumber] = useState(initial.leadWhatsappNumber);
  const [greeting, setGreeting] = useState(initial.bioGreeting);
  const [campaign, setCampaign] = useState("");
  const [pending, startTransition] = useTransition();

  const handleSave = () => {
    startTransition(async () => {
      const result = await updateSiteWebhookConfig({
        siteWebhookSecret: secret || null,
        leadWhatsappNumber: waNumber || null,
        bioGreeting: greeting || null,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Configuração salva");
    });
  };

  const origin =
    typeof window !== "undefined"
      ? `${window.location.protocol}//${window.location.host}`
      : "";
  const campaignSlug =
    campaign
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "")
      .slice(0, 60) || "bio";
  const bioLink = `${origin}/go/${tenantSlug}?c=${campaignSlug}`;

  const handleGenerate = () => {
    startTransition(async () => {
      const result = await generateSiteWebhookSecret();
      setSecret(result.secret);
      toast.success("Novo secret gerado — salve e atualize no site");
    });
  };

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.protocol}//${window.location.host}/api/webhooks/site/${tenantSlug}`
      : `/api/webhooks/site/${tenantSlug}`;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Leads do site</h2>
        <p className="text-xs text-muted-foreground">
          Receba no kanban os contatos do formulário do site. Qualquer
          ferramenta que faça <code>POST</code> de JSON serve: o próprio site,
          Elementor, Zapier, n8n…
        </p>
      </div>

      <div className="rounded-lg border bg-muted/30 p-3">
        <Label className="text-xs uppercase text-muted-foreground">
          Webhook URL deste tenant
        </Label>
        <div className="mt-1 flex items-center gap-2">
          <code className="flex-1 rounded bg-background px-2 py-1.5 text-xs font-mono break-all">
            {webhookUrl}
          </code>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              navigator.clipboard.writeText(webhookUrl);
              toast.success("Copiado");
            }}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Leads entram no primeiro estágio do funil com origem{" "}
          <strong>Site</strong>. Se o telefone ou e-mail já existir, o lead
          NÃO é duplicado — a mensagem nova entra no diário dele.
        </p>
      </div>

      <div className="space-y-3 rounded-lg border bg-card p-4">
        <h3 className="text-sm font-semibold">Secret de validação</h3>
        <p className="text-[11px] text-muted-foreground">
          Envie um header <code>X-Site-Webhook-Secret</code> com o valor
          abaixo — ou, se a ferramenta não suportar headers, anexe{" "}
          <code>?secret=&lt;valor&gt;</code> na URL. Sem secret configurado, o
          webhook aceita qualquer POST nessa URL — não use em produção.
        </p>

        <div className="space-y-1">
          <Label htmlFor="secret">Secret</Label>
          <div className="flex items-center gap-2">
            <Input
              id="secret"
              type="text"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="(nenhum — sem validação)"
              disabled={pending}
              className="font-mono text-xs"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={handleGenerate}
              disabled={pending}
              title="Gerar secret aleatório"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            {secret ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(secret);
                  toast.success("Copiado");
                }}
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border bg-card p-4">
        <h3 className="text-sm font-semibold">Formato do payload</h3>
        <p className="text-[11px] text-muted-foreground">
          Body JSON. Só <code>name</code> é obrigatório.
        </p>
        <pre className="overflow-x-auto rounded bg-muted/40 p-3 text-[11px] font-mono leading-relaxed">
          {`{
  "name": "Maria Silva",
  "phone": "(11) 99999-8888",
  "email": "maria@email.com",
  "modality": "GB1",
  "address": "Tatuapé, São Paulo",
  "message": "Quero saber sobre aulas pro meu filho de 6 anos",
  "source": "formulario-home"
}`}
        </pre>
        <p className="text-[11px] text-muted-foreground">
          <code>modality</code> deve ser o nome EXATO de uma modalidade ativa
          (Configurações → Modalidades) — vira a modalidade do card no kanban.
          Nome desconhecido não dá erro: fica registrado no diário pro
          atendente classificar. <code>address</code> e <code>message</code>{" "}
          também vão pro diário do lead.
        </p>
        <p className="text-[11px] text-muted-foreground">
          Exemplo de teste via terminal:
        </p>
        <pre className="overflow-x-auto rounded bg-muted/40 p-3 text-[11px] font-mono leading-relaxed">
          {`curl -X POST "${webhookUrl}" \\
  -H "Content-Type: application/json" \\
  -H "X-Site-Webhook-Secret: <secret>" \\
  -d '{"name":"Teste Site","phone":"(11) 99999-0000","message":"olá"}'`}
        </pre>
      </div>

      <div className="space-y-3 rounded-lg border bg-card p-4">
        <div>
          <h3 className="text-sm font-semibold">Links na bio (atribuição de campanha)</h3>
          <p className="text-[11px] text-muted-foreground">
            Gera links <code>/go/{tenantSlug}</code> pra usar na bio do
            Instagram. Cada link abre o WhatsApp com uma mensagem pronta que
            carrega um marcador <code>[#campanha]</code> invisível pro lead —
            quando ele envia, a campanha fica gravada na origem do lead no
            kanban. Assim dá pra saber de qual post/anúncio cada matrícula veio.
          </p>
        </div>

        <div className="space-y-1">
          <Label htmlFor="wa">Número de WhatsApp que recebe os leads</Label>
          <Input
            id="wa"
            type="text"
            value={waNumber}
            onChange={(e) => setWaNumber(e.target.value)}
            placeholder="55 11 99999-8888 (com DDI e DDD)"
            disabled={pending}
          />
          <p className="text-[11px] text-muted-foreground">
            Com DDI e DDD, ex.: <code>5511999998888</code>. É o número público
            do WhatsApp da unidade — <strong>não</strong> o da API de disparo.
          </p>
        </div>

        <div className="space-y-1">
          <Label htmlFor="greeting">Mensagem pré-preenchida</Label>
          <Input
            id="greeting"
            type="text"
            value={greeting}
            onChange={(e) => setGreeting(e.target.value)}
            placeholder="Olá! Vim pela bio do Instagram e quero saber mais 🙂"
            disabled={pending}
          />
          <p className="text-[11px] text-muted-foreground">
            O marcador <code>[#campanha]</code> é anexado automaticamente ao
            final. Vazio = usa a saudação padrão.
          </p>
        </div>

        <div className="space-y-1 border-t pt-3">
          <Label htmlFor="camp">Gerar link pra uma campanha</Label>
          <Input
            id="camp"
            type="text"
            value={campaign}
            onChange={(e) => setCampaign(e.target.value)}
            placeholder="kids-promo"
            disabled={pending}
          />
          <div className="mt-1 flex items-center gap-2">
            <code className="flex-1 rounded bg-background px-2 py-1.5 text-xs font-mono break-all">
              {bioLink}
            </code>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(bioLink);
                toast.success("Link copiado");
              }}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Salve o número acima antes de usar o link. Sem número configurado,
            o link mostra um aviso em vez de abrir o WhatsApp.
          </p>
        </div>
      </div>

      <Button onClick={handleSave} disabled={pending} className="w-full">
        {pending ? "Salvando…" : "Salvar configuração"}
      </Button>
    </div>
  );
}
