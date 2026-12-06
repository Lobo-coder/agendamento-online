import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import { getSettings } from "@/lib/data";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

// Base: uma fonte só. Cada cliente escolhe as suas (título em --font-title, corpo em --font-body).
const body = Figtree({ variable: "--font-body", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${s.nome_negocio} | Agende online`, template: `%s | ${s.nome_negocio}` },
    description: s.slogan || s.hero_subtitulo,
  };
}

export const viewport: Viewport = { themeColor: "#f6f5f2" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={body.variable}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
