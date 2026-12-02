import type { Metadata, Viewport } from "next";
import { Barlow, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { Toaster } from "sonner";

import { MoneyProvider } from "@/components/money-provider";
import { getCurrentTenant } from "@/server/tenant";

import "./globals.css";
import { ServiceWorkerRegister } from "./sw-register";

// v1.2-O: fonte da marca (Barlow ≈ AdiHaus DIN). Mantém o nome da variável
// --font-geist-sans pra não mexer no globals.css / componentes.
const geistSans = Barlow({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Título da aba dinâmico (v1.1-AZ): usa o nome do tenant do domínio.
export async function generateMetadata(): Promise<Metadata> {
  const tenant = await getCurrentTenant();
  const name = tenant?.name ?? "Gracie Barra Anália Franco";
  const description = "Gestão comercial para academias — Simplifica Online";

  // metadataBase = origem atual (por tenant) — sem isso o Next gera a URL do
  // og:image como localhost e o preview (WhatsApp/redes) não carrega a imagem.
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "app.gbanaliafranco.com.br";
  const proto = h.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https");
  const base = `${proto}://${host}`;
  // URL ABSOLUTA explícita do logo (preview do WhatsApp/redes). Em dev o Next
  // resolveria imagem de arquivo-convenção como localhost; apontar direto pro
  // host atual garante a URL certa por tenant em produção.
  const ogImage = `${base}/icon-512.png`;

  return {
    metadataBase: new URL(base),
    title: name,
    description,
    applicationName: name,
    appleWebApp: { capable: true, statusBarStyle: "default", title: name },
    icons: {
      icon: "/icon-192.png",
      apple: "/icon-180.png",
    },
    openGraph: {
      type: "website",
      siteName: name,
      title: name,
      description,
      locale: "pt_BR",
      url: base,
      images: [{ url: ogImage, width: 512, height: 512, alt: name }],
    },
    twitter: {
      card: "summary",
      title: name,
      description,
      images: [ogImage],
    },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const tenant = await getCurrentTenant();
  return { themeColor: tenant?.primaryColor ?? "#8B0000" };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        {/* v1.2-BC: modo discrição — sempre começa oculto (sem flash de valores). */}
        <script
          dangerouslySetInnerHTML={{
            __html: 'document.documentElement.dataset.hideMoney="1"',
          }}
        />
        {children}
        <MoneyProvider />
        <Toaster richColors position="top-right" />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
