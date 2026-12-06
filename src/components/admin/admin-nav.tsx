"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing, CalendarDays, Clock, Images, LayoutDashboard, LayoutGrid, Settings, Tag, Users } from "lucide-react";

/**
 * Menu do painel. `variant="lateral"`: coluna à esquerda no computador; `variant="topo"`: grade de ícones no
 * celular. `resourcesLabel` é o nome que o negócio dá às agendas ("Quadras", "Profissionais"…).
 * `showResources`: com uma agenda só, o item some (a profissional não precisa dele). Ao cadastrar uma segunda
 * (parceira de negócio), ele aparece sozinho.
 */
export function AdminNav({
  resourcesLabel,
  showResources,
  variant,
  children,
}: {
  resourcesLabel: string;
  showResources: boolean;
  variant: "lateral" | "topo";
  children?: React.ReactNode;
}) {
  const pathname = usePathname();
  const lateral = variant === "lateral";
  const LINKS = [
    { href: "/admin", label: "Painel", short: "Painel", icon: LayoutDashboard },
    { href: "/admin/agenda", label: "Agenda", short: "Agenda", icon: CalendarDays },
    { href: "/admin/lembretes", label: "Lembretes da semana", short: "Lembretes", icon: BellRing },
    { href: "/admin/clientes", label: "Clientes", short: "Clientes", icon: Users },
    { href: "/admin/servicos", label: "Serviços", short: "Serviços", icon: Tag },
    ...(showResources ? [{ href: "/admin/recursos", label: resourcesLabel, short: resourcesLabel, icon: LayoutGrid }] : []),
    { href: "/admin/galeria", label: "Galeria", short: "Galeria", icon: Images },
    { href: "/admin/horarios", label: "Horários e bloqueios", short: "Horários", icon: Clock },
    { href: "/admin/configuracoes", label: "Configurações", short: "Ajustes", icon: Settings },
  ];
  return (
    <nav aria-label="Menu do painel" className={lateral ? "flex flex-col gap-1" : "grid w-full grid-cols-5 gap-1"}>
      {LINKS.map(({ href, label, short, icon: Icon }) => {
        // Editar um atendimento (/admin/agendamentos/…) é parte da agenda.
        const active =
          href === "/admin" ? pathname === "/admin" : pathname.startsWith(href) || (href === "/admin/agenda" && pathname.startsWith("/admin/agendamentos"));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={
              lateral
                ? `flex min-h-11 items-center gap-3 rounded-xl px-4 py-2.5 text-[15px] transition ${
                    active ? "bg-primary-soft font-semibold text-primary" : "text-ink/80 hover:bg-surface-2 hover:text-ink"
                  }`
                : `flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-medium transition ${
                    active ? "bg-primary text-white" : "text-muted hover:bg-surface-2 hover:text-ink"
                  }`
            }
          >
            <Icon className={lateral ? "size-5" : "size-4"} /> {lateral ? label : short}
          </Link>
        );
      })}
      {/* No celular o "Sair" é mais uma casa da grade (no computador fica no pé da coluna). */}
      {children}
    </nav>
  );
}
