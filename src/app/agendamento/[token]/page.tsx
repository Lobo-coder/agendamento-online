import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarCheck, Clock, MapPin, MessageCircle } from "lucide-react";
import { Brand } from "@/components/ui/brand";
import { btn } from "@/components/ui/button";
import { getAppointmentByToken, getSettings } from "@/lib/data";
import { formatMoney, whatsappLink } from "@/lib/format";
import { firstName } from "@/lib/messages";
import { capitalize, formatDateLong, formatDuration, timePart } from "@/lib/time";

// Página pessoal (o link é da cliente): fora dos buscadores.
export const metadata: Metadata = { title: "Seu agendamento", robots: { index: false, follow: false } };

const SITUACAO = {
  agendado: { label: "Confirmado", className: "bg-success-soft text-success" },
  concluido: { label: "Realizado", className: "bg-surface-2 text-muted" },
  cancelado: { label: "Cancelado", className: "bg-danger-soft text-danger" },
  faltou: { label: "Não compareceu", className: "bg-warn-soft text-warn" },
} as const;

export default async function AgendamentoPage({ params }: PageProps<"/agendamento/[token]">) {
  const [{ token }, s] = await Promise.all([params, getSettings()]);
  const a = await getAppointmentByToken(token);
  if (!a) notFound();
  const dia = capitalize(formatDateLong(a.starts_at.slice(0, 10)));
  const situacao = SITUACAO[a.status];
  const conversa = whatsappLink(
    s.whatsapp,
    `Olá! Sobre o meu horário de ${dia.toLowerCase()}, às ${timePart(a.starts_at)} (${a.servico_nome}): `,
  );

  return (
    <>
      <header className="border-b border-line/70 bg-bg">
        <div className="mx-auto flex h-16 max-w-xl items-center px-4">
          <Brand name={s.nome_negocio} />
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-10">
        <p className="text-sm text-muted">Olá, {firstName(a.cliente_nome)}!</p>
        <h1 className="mt-1 text-3xl font-semibold">Seu agendamento</h1>

        <section className="mt-6 rounded-3xl border border-line bg-surface p-6 shadow-soft">
          <div className="flex items-start justify-between gap-3">
            <p className="flex items-center gap-2 font-display text-2xl">
              <CalendarCheck className="size-6 text-primary" /> {dia}
            </p>
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${situacao.className}`}>{situacao.label}</span>
          </div>
          <p className="mt-2 flex items-center gap-2 text-muted">
            <Clock className="size-4" /> {timePart(a.starts_at)} às {timePart(a.ends_at)} · {formatDuration(a.duracao_minutos)}
          </p>
          <ul className="mt-5 divide-y divide-line border-t border-line text-sm">
            {a.servicos.map((nome) => (
              <li key={nome} className="py-2.5">
                {nome}
              </li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-line pt-3 font-semibold">
            <span>Valor</span> <span>{formatMoney(a.preco_centavos)}</span>
          </p>
          {s.endereco && (
            <p className="mt-5 flex gap-2 text-sm">
              <MapPin className="size-4 shrink-0 text-primary" />
              {s.mapa_url ? (
                <a href={s.mapa_url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {s.endereco}
                </a>
              ) : (
                s.endereco
              )}
            </p>
          )}
        </section>

        {s.aviso_agendamento && a.status === "agendado" && <p className="mt-5 rounded-2xl bg-surface-2 p-4 text-sm text-muted">{s.aviso_agendamento}</p>}

        <div className="mt-6 flex flex-col gap-3">
          {s.whatsapp && (
            <a href={conversa} target="_blank" rel="noopener noreferrer" className={btn("whatsapp", "lg")}>
              <MessageCircle className="size-5" /> {a.status === "agendado" ? "Remarcar ou cancelar pelo WhatsApp" : "Falar pelo WhatsApp"}
            </a>
          )}
          <Link href="/agendar" className={btn("outline", "lg")}>
            Fazer outro agendamento
          </Link>
        </div>
        <p className="mt-6 text-center text-xs text-muted">
          Guarde este link: ele mostra sempre a situação atualizada do seu horário.{" "}
          <Link href="/privacidade" className="underline hover:text-ink">
            Privacidade
          </Link>
        </p>
      </main>
    </>
  );
}
