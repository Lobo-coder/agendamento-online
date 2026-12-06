import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, AtSign, CalendarCheck, Clock, MapPin, MessageCircle } from "lucide-react";
import { Carrossel } from "@/components/premium/carrossel";
import { Brand, Logo } from "@/components/ui/brand";
import { btn } from "@/components/ui/button";
import { describeHours } from "@/lib/availability";
import { getSettings, listBusinessHours, listGallery, listPublicServices } from "@/lib/data";
import { formatPrice, whatsappLink } from "@/lib/format";
import { WEEKDAYS, formatDuration } from "@/lib/time";

/**
 * Vitrine de demonstração: neutra de propósito, só para mostrar o motor funcionando.
 * Cada negócio pode ganhar uma vitrine própria (cores, fontes, layout, fotos). Todos os textos vêm de Ajustes, no painel.
 */

/** "Texto com *destaque*": o trecho entre asteriscos sai em itálico. Opcional: só aparece se o texto usar asteriscos. */
function Highlight({ text }: { text: string }) {
  return text.split("*").map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
}

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  const [s, services, hours, galeria] = await Promise.all([getSettings(), listPublicServices(), listBusinessHours(), listGallery()]);
  // Trabalhos (a profissional troca as fotos em Galeria, no painel).
  const fotos = galeria.map((f) => ({ src: f.url, alt: f.alt || `Trabalho de ${s.nome_negocio}` }));
  // Semana começando na segunda, que é como as pessoas leem horário de funcionamento.
  const week = [...hours.filter((h) => h.dia_semana !== 0), ...hours.filter((h) => h.dia_semana === 0)];

  return (
    <>
      <header className="border-b border-line bg-bg">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <Brand name={s.nome_negocio} />
          <Link href="/agendar" className={btn("primary", "sm")}>
            Agendar
          </Link>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-4 pb-16 pt-16 sm:pt-24">
          <div className="max-w-3xl animate-fade-up">
            {s.slogan && <p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-primary">{s.slogan}</p>}
            <h1 className="text-4xl leading-[1.1] sm:text-6xl">
              <Highlight text={s.hero_titulo} />
            </h1>
            <p className="mt-6 max-w-2xl text-lg text-muted">{s.hero_subtitulo}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/agendar" className={btn("gold", "lg")}>
                <CalendarCheck className="size-5" /> Agendar meu horário
              </Link>
              <a href="#servicos" className={btn("outline", "lg")}>
                Ver serviços e valores
              </a>
            </div>
          </div>
        </section>

        {s.sobre && (
          <section className="border-y border-line bg-surface">
            <div className="mx-auto max-w-5xl px-4 py-14">
              <h2 className="text-3xl sm:text-4xl">Sobre</h2>
              <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted">{s.sobre}</p>
            </div>
          </section>
        )}

        <section id="servicos" className="mx-auto max-w-5xl px-4 py-16 sm:py-20">
          <h2 className="text-3xl sm:text-4xl">Serviços e valores</h2>
          <p className="mt-3 max-w-xl text-muted">Toque no serviço e veja na hora os horários livres na agenda.</p>
          <ul className="mt-8 divide-y divide-line rounded-2xl border border-line bg-surface">
            {services.map((sv) => (
              <li key={sv.id}>
                <Link href={`/agendar?servico=${sv.id}`} className="group flex items-center justify-between gap-4 px-5 py-4">
                  <span className="flex min-w-0 items-center gap-4">
                    {sv.foto_url && <Image src={sv.foto_url} alt="" width={56} height={56} className="size-14 shrink-0 rounded-xl object-cover" />}
                    <span className="min-w-0">
                      <span className="block font-semibold leading-snug group-hover:text-primary">{sv.nome}</span>
                      {sv.descricao && <span className="mt-0.5 block text-[0.9375rem] leading-snug text-muted">{sv.descricao}</span>}
                      <span className="mt-1.5 flex items-center gap-1.5 text-sm text-muted">
                        <Clock className="size-3.5" aria-hidden /> {formatDuration(sv.duracao_minutos)}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="font-display num text-lg">{formatPrice(sv.preco_centavos)}</span>
                    <ArrowRight className="size-4 text-muted transition group-hover:translate-x-1 group-hover:text-primary" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {fotos.length > 0 && (
          <section className="overflow-hidden bg-surface-2 py-16 sm:py-20">
            <div className="mx-auto max-w-5xl px-4">
              <h2 className="text-3xl sm:text-4xl">Trabalhos</h2>
            </div>
            <div className="mx-auto mt-8 max-w-6xl">
              <Carrossel fotos={fotos} />
            </div>
          </section>
        )}

        <section className="mx-auto max-w-5xl px-4 py-16 sm:py-20">
          <h2 className="text-3xl sm:text-4xl">Como funciona</h2>
          <ol className="mt-8 grid gap-8 sm:grid-cols-3">
            {[
              ["Escolha o serviço", "Você já vê o valor e quanto tempo leva, antes de marcar."],
              ["Escolha o dia e o horário", "Só aparecem os horários livres. Sem esperar resposta no WhatsApp."],
              ["É só vir", "Seu horário fica guardado, e você ainda pode receber um lembrete pelo WhatsApp."],
            ].map(([t, d], i) => (
              <li key={t} className="border-t-2 border-primary pt-4">
                <span className="text-sm font-semibold text-primary">Passo {i + 1}</span>
                <h3 className="mt-1 text-xl">{t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="contato" className="border-t border-line bg-surface py-16">
          <div className="mx-auto grid max-w-5xl gap-12 px-4 md:grid-cols-2">
            <div>
              <h2 className="text-2xl">Horários</h2>
              <dl className="mt-6 divide-y divide-line text-base">
                {week.map((h) => (
                  <div key={h.dia_semana} className="flex justify-between gap-4 py-3">
                    <dt className="font-medium">{WEEKDAYS[h.dia_semana]}</dt>
                    <dd className={`num ${h.atende ? "" : "text-muted"}`}>{describeHours(h)}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div>
              <h2 className="text-2xl">Onde estamos</h2>
              <ul className="mt-6 space-y-4 text-base">
                {s.endereco && (
                  <li className="flex gap-3">
                    <MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                    {s.mapa_url ? (
                      <a href={s.mapa_url} target="_blank" rel="noopener noreferrer" className="underline decoration-line decoration-2 underline-offset-4 hover:decoration-primary">
                        {s.endereco}
                      </a>
                    ) : (
                      s.endereco
                    )}
                  </li>
                )}
                {s.whatsapp && (
                  <li className="flex gap-3">
                    <MessageCircle className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                    <a
                      href={whatsappLink(s.whatsapp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline decoration-line decoration-2 underline-offset-4 hover:decoration-primary"
                    >
                      Chamar no WhatsApp
                    </a>
                  </li>
                )}
                {s.instagram && (
                  <li className="flex gap-3">
                    <AtSign className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                    <a
                      href={`https://instagram.com/${s.instagram.replace(/^@/, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline decoration-line decoration-2 underline-offset-4 hover:decoration-primary"
                    >
                      @{s.instagram.replace(/^@/, "")}
                    </a>
                  </li>
                )}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-night py-10 text-center text-xs text-white/70">
        <div className="mb-4 flex justify-center">
          <Logo name={s.nome_negocio} tone="dark" />
        </div>
        © {new Date().getFullYear()} {s.nome_negocio} ·{" "}
        <Link href="/privacidade" className="hover:text-white hover:underline">
          Privacidade
        </Link>{" "}
        ·{" "}
        <Link href="/admin" className="hover:text-white hover:underline">
          Área do profissional
        </Link>
        {/* Atribuição exigida pela licença do Skiper UI (carrossel da galeria). */}
        {fotos.length > 0 && <p className="mt-2 text-[10px] text-white/50">Carrossel inspirado no Skiper UI</p>}
      </footer>
    </>
  );
}
