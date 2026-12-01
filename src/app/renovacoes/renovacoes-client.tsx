"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { RenewalCounts, RenewalRow, RenewalWindow } from "@/server/renewals";

import { renewEnrollment } from "./actions";

const ALL = "__all__";
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dmy = (d: Date | string) => new Date(d).toLocaleDateString("pt-BR");

type Props = {
  rows: RenewalRow[];
  counts: RenewalCounts;
  totalAnnual: number;
  within: RenewalWindow;
  planId: string | null;
  sellerId: string | null;
  plans: { id: string; name: string }[];
  sellers: { id: string; name: string }[];
  hideFinancials: boolean;
  canSetValue: boolean;
};

export function RenovacoesClient({
  rows,
  counts,
  totalAnnual,
  within,
  planId,
  sellerId,
  plans,
  sellers,
  hideFinancials,
  canSetValue,
}: Props) {
  const router = useRouter();
  const [target, setTarget] = useState<RenewalRow | null>(null);

  const setParam = (key: "within" | "plan" | "seller", value: string | null) => {
    const cur: Record<string, string | null> = { within, plan: planId, seller: sellerId };
    cur[key] = value === ALL ? null : value;
    const qs = new URLSearchParams();
    if (cur.within) qs.set("within", cur.within);
    if (cur.plan) qs.set("plan", cur.plan);
    if (cur.seller) qs.set("seller", cur.seller);
    router.push(`/renovacoes?${qs.toString()}`);
  };

  const kpis: { key: RenewalWindow; label: string; value: number; tone: string }[] = [
    { key: "overdue", label: "Já venceram", value: counts.overdue, tone: "danger" },
    { key: "30", label: "Vence em 30 dias", value: counts.d30, tone: "warning" },
    { key: "60", label: "31–60 dias", value: counts.d60, tone: "neutral" },
    { key: "90", label: "61–90 dias", value: counts.d90, tone: "neutral" },
    { key: "all", label: "Anuais ativos", value: totalAnnual, tone: "neutral" },
  ];

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {kpis.map((k) => {
          const active = within === k.key;
          const color =
            k.tone === "danger"
              ? "text-red-700 dark:text-red-300"
              : k.tone === "warning"
                ? "text-amber-700 dark:text-amber-300"
                : "";
          return (
            <button
              key={k.key}
              type="button"
              onClick={() => setParam("within", k.key)}
              className={`rounded-lg border bg-card p-4 text-left transition-colors hover:bg-muted/40 ${active ? "ring-2 ring-primary" : ""}`}
            >
              <div className="text-xs uppercase text-muted-foreground">{k.label}</div>
              <div className={`mt-1 text-2xl font-semibold ${color}`}>{k.value}</div>
            </button>
          );
        })}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={planId ?? ALL} onValueChange={(v) => setParam("plan", v)}>
          <SelectTrigger className="h-9 w-auto min-w-44 text-xs">
            <SelectValue placeholder="Todos os planos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos os planos</SelectItem>
            {plans.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sellerId ?? ALL} onValueChange={(v) => setParam("seller", v)}>
          <SelectTrigger className="h-9 w-auto min-w-44 text-xs">
            <SelectValue placeholder="Todas as vendedoras" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as vendedoras</SelectItem>
            {sellers.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Ninguém pra renovar nesse filtro. 🎉
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-muted-foreground">
                <th className="px-3 py-2 text-left font-medium">Aluno</th>
                <th className="px-3 py-2 text-left font-medium">Plano</th>
                <th className="px-3 py-2 text-right font-medium">Matrícula</th>
                <th className="px-3 py-2 text-right font-medium">Renovação</th>
                <th className="px-3 py-2 text-right font-medium">Faltam</th>
                <th className="px-3 py-2 text-left font-medium">Vendedora</th>
                {hideFinancials ? null : <th className="px-3 py-2 text-right font-medium">Mensal</th>}
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.enrollmentId} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <div className="font-medium">{r.leadName}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {r.monthsInGym} {r.monthsInGym === 1 ? "mês" : "meses"} de casa
                      {r.alreadyRenewed ? " · já renovou" : ""}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{r.planName}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{dmy(r.enrolledAt)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{dmy(r.renewalDate)}</td>
                  <td className="px-3 py-2 text-right">
                    <DaysBadge days={r.daysUntil} />
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{r.sellerName ?? "—"}</td>
                  {hideFinancials ? null : (
                    <td className="px-3 py-2 text-right tabular-nums">
                      {r.monthlyValue != null ? brl(r.monthlyValue) : "—"}
                    </td>
                  )}
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setTarget(r)}>
                      <RefreshCw className="mr-1 h-3.5 w-3.5" /> Renovar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RenewDialog target={target} onClose={() => setTarget(null)} canSetValue={canSetValue} />
    </div>
  );
}

function DaysBadge({ days }: { days: number }) {
  const cls =
    days < 0
      ? "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200"
      : days <= 30
        ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
        : "bg-muted text-muted-foreground";
  const label = days < 0 ? `venceu há ${Math.abs(days)}d` : `${days} dias`;
  return (
    <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-semibold ${cls}`}>
      {label}
    </span>
  );
}

function RenewDialog({
  target,
  onClose,
  canSetValue,
}: {
  target: RenewalRow | null;
  onClose: () => void;
  canSetValue: boolean;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {target ? <RenewBody key={target.enrollmentId} target={target} onClose={onClose} canSetValue={canSetValue} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function RenewBody({
  target,
  onClose,
  canSetValue,
}: {
  target: RenewalRow;
  onClose: () => void;
  canSetValue: boolean;
}) {
  const router = useRouter();
  const [newValue, setNewValue] = useState("");
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    const parsedValue =
      canSetValue && newValue.trim() ? Number(newValue.replace(",", ".")) : null;
    if (parsedValue != null && (!Number.isFinite(parsedValue) || parsedValue <= 0)) {
      return void toast.error("Nova mensalidade inválida");
    }
    startTransition(async () => {
      const r = await renewEnrollment({
        enrollmentId: target.enrollmentId,
        newMonthlyValue: parsedValue,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Renovado até ${dmy(r.renewedUntil)}`);
      onClose();
      router.refresh();
    });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Renovar matrícula</DialogTitle>
        <DialogDescription>{target.leadName}</DialogDescription>
      </DialogHeader>
      <div className="space-y-3 text-sm">
        <div className="rounded-md border p-3">
          <div>
            <span className="text-muted-foreground">Renovação atual: </span>
            <b>{dmy(target.renewalDate)}</b>
          </div>
          <div className="text-muted-foreground">
            Renovar empurra por mais 1 ano (12 meses).
          </div>
        </div>
        {canSetValue ? (
          <div className="space-y-1">
            <Label htmlFor="newval">Nova mensalidade (opcional — reajuste)</Label>
            <Input
              id="newval"
              inputMode="decimal"
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              placeholder={target.monthlyValue != null ? `atual ${brl(target.monthlyValue)}` : "deixe vazio pra manter"}
              disabled={pending}
            />
          </div>
        ) : null}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={confirm} disabled={pending}>
          {pending ? "Renovando…" : "Confirmar renovação"}
        </Button>
      </DialogFooter>
    </>
  );
}
