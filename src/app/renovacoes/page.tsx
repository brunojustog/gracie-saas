import { Button } from "@/components/ui/button";
import { TopNav } from "@/components/top-nav";
import { prisma } from "@/lib/prisma";
import { signOut } from "@/server/auth";
import { roleAtLeast } from "@/server/rbac";
import { getRenewalsForTenant, type RenewalWindow } from "@/server/renewals";
import { requireTenantUser } from "@/server/tenant";

import { RenovacoesClient } from "./renovacoes-client";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ within?: string; plan?: string; seller?: string }>;

const WINDOWS: RenewalWindow[] = ["overdue", "30", "60", "90", "all"];

export default async function RenovacoesPage({ searchParams }: { searchParams: SearchParams }) {
  const { tenant, user, membership } = await requireTenantUser();
  const sp = await searchParams;

  const within = (WINDOWS.includes(sp.within as RenewalWindow) ? sp.within : "90") as RenewalWindow;
  const planId = sp.plan || undefined;
  const sellerId = sp.seller || undefined;

  const [{ rows, counts, totalAnnual }, plans, sellerRows] = await Promise.all([
    getRenewalsForTenant(membership, { within, planId, sellerId }),
    prisma.plan.findMany({
      where: { tenantId: tenant.id, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.tenantUser.findMany({
      where: { tenantId: tenant.id, active: true, role: { in: ["ADMIN", "MANAGER", "SELLER"] } },
      select: { user: { select: { id: true, name: true, email: true } } },
    }),
  ]);

  const sellers = sellerRows
    .map((s) => ({ id: s.user.id, name: s.user.name ?? s.user.email }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <TopNav
        tenantName={tenant.name}
        tenantColor={tenant.primaryColor}
        userEmail={user.email}
        role={membership.role}
        signOutSlot={
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <Button type="submit" variant="outline" size="sm" className="h-8">
              Sair
            </Button>
          </form>
        }
      />
      <main className="mx-auto max-w-[1200px] space-y-4 px-4 py-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Renovações</h1>
          <p className="text-sm text-muted-foreground">
            Alunos próximos do aniversário de matrícula (renovação anual).
          </p>
        </div>
        <RenovacoesClient
          rows={rows}
          counts={counts}
          totalAnnual={totalAnnual}
          within={within}
          planId={planId ?? null}
          sellerId={sellerId ?? null}
          plans={plans}
          sellers={sellers}
          hideFinancials={membership.role === "SELLER"}
          canSetValue={roleAtLeast(membership.role, "MANAGER")}
        />
      </main>
    </>
  );
}
