import Link from "next/link";

const ABAS = [
  { id: "semana", label: "Lembretes da semana", href: "/admin/lembretes" },
  { id: "fechamento", label: "Fechamento mensal", href: "/admin/lembretes/mensal?tipo=fechamento" },
  { id: "cronograma", label: "Cronograma mensal", href: "/admin/lembretes/mensal?tipo=cronograma" },
] as const;

/** Abas da área de mensagens para as clientes: semana, fechamento e cronograma. */
export function MensagensAbas({ ativa }: { ativa: (typeof ABAS)[number]["id"] }) {
  return (
    <nav className="mb-6 flex flex-wrap gap-2" aria-label="Mensagens para as clientes">
      {ABAS.map((a) => (
        <Link
          key={a.id}
          href={a.href}
          aria-current={a.id === ativa ? "page" : undefined}
          className={`rounded-full border px-4 py-2 text-sm font-medium ${a.id === ativa ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-muted hover:text-ink"}`}
        >
          {a.label}
        </Link>
      ))}
    </nav>
  );
}
