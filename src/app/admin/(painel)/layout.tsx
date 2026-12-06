import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, LogOut } from "lucide-react";
import { signOut } from "@/auth";
import { AdminNav } from "@/components/admin/admin-nav";
import { Logo } from "@/components/ui/brand";
import { requireAdmin } from "@/lib/admin";
import { getSettings, listResources } from "@/lib/data";
import { plural } from "@/lib/format";

export const metadata: Metadata = { title: "Painel", robots: { index: false } };

/**
 * Painel: no computador, menu numa coluna à esquerda (logo do cliente, itens, e no pé "Ver o site" e "Sair");
 * no celular, grade de ícones no topo.
 */
export default async function PainelLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireAdmin();
  const [settings, resources] = await Promise.all([getSettings(), listResources()]);
  const navProps = { resourcesLabel: plural(settings.rotulo_recurso), showResources: resources.length > 1 };

  async function sair() {
    "use server";
    await signOut({ redirectTo: "/admin/login" });
  }

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="hidden w-72 shrink-0 border-r border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <Link href="/admin" className="flex flex-col items-start gap-1.5 px-7 pb-6 pt-7">
          <Logo name={settings.nome_negocio} />
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">Painel</span>
        </Link>
        <div className="flex-1 overflow-y-auto px-4">
          <AdminNav variant="lateral" {...navProps} />
        </div>
        <div className="space-y-1 border-t border-line px-4 py-4 text-sm">
          <Link href="/" target="_blank" className="flex min-h-11 items-center gap-3 rounded-xl px-4 text-ink/80 hover:bg-surface-2 hover:text-ink">
            <ExternalLink className="size-4" /> Ver o site
          </Link>
          <form action={sair} className="flex items-center justify-between gap-2">
            <button type="submit" className="flex min-h-11 items-center gap-3 rounded-xl px-4 text-ink/80 hover:bg-surface-2 hover:text-ink">
              <LogOut className="size-4" /> Sair
            </button>
            <span className="truncate pr-2 text-xs text-muted" title={user.email ?? undefined}>
              {user.email}
            </span>
          </form>
        </div>
      </aside>

      <header className="z-20 border-b border-line bg-surface/90 backdrop-blur lg:hidden">
        <div className="mx-auto max-w-5xl px-4 py-3">
          <AdminNav variant="topo" {...navProps}>
            <form action={sair} className="contents">
              <button
                type="submit"
                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-medium text-muted hover:bg-surface-2 hover:text-ink"
              >
                <LogOut className="size-4" /> Sair
              </button>
            </form>
          </AdminNav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-8 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
