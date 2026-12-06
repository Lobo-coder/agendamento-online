import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, ChevronRight, Search } from "lucide-react";
import { PageTitle } from "@/components/admin/page-title";
import { inputClass } from "@/components/ui/button";
import { getSettings, listClients } from "@/lib/data";
import { formatMoney, formatPhone, normalizeText } from "@/lib/format";
import { formatDateShort, nowInTz, timePart } from "@/lib/time";

export const metadata: Metadata = { title: "Clientes" };

export default async function ClientesPage({ searchParams }: PageProps<"/admin/clientes">) {
  const [{ q }, settings] = await Promise.all([searchParams, getSettings()]);
  const clients = await listClients(nowInTz(settings.timezone));
  const busca = typeof q === "string" ? q.trim() : "";
  const term = normalizeText(busca);
  const digits = busca.replace(/\D/g, "");
  const shown = busca
    ? clients.filter((c) => normalizeText(c.nome).includes(term) || (digits.length >= 3 && c.whatsapp.includes(digits)))
    : clients;

  return (
    <>
      <PageTitle
        title="Clientes"
        subtitle={`${clients.length} ${clients.length === 1 ? "cliente" : "clientes"}. Toque numa cliente para ver a ficha, o histórico e as observações.`}
      />

      <form className="relative mb-5" role="search">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          name="q"
          defaultValue={busca}
          placeholder="Buscar pelo nome ou telefone"
          aria-label="Buscar cliente"
          className={`${inputClass} pl-10`}
        />
      </form>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-muted">
          {busca ? `Nenhuma cliente encontrada para "${busca}".` : "As clientes aparecem aqui assim que agendarem pela primeira vez."}
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {shown.map((c) => (
            <li key={c.id}>
              <Link href={`/admin/clientes/${c.id}`} className="flex items-center gap-4 px-4 py-3.5 hover:bg-surface-2">
                <span className="flex-1">
                  <span className="block font-semibold">{c.nome}</span>
                  <span className="text-xs text-muted">
                    {formatPhone(c.whatsapp)} · {c.atendimentos} {c.atendimentos === 1 ? "atendimento" : "atendimentos"} ·{" "}
                    {formatMoney(c.total_centavos)}
                    {c.ultimo && ` · último em ${formatDateShort(c.ultimo.slice(0, 10))}`}
                  </span>
                </span>
                {c.proximo && (
                  <span className="hidden items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary sm:flex">
                    <CalendarClock className="size-3.5" /> {formatDateShort(c.proximo.slice(0, 10))} às {timePart(c.proximo)}
                  </span>
                )}
                <ChevronRight className="size-4 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
