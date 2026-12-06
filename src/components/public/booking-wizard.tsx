"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, Circle, CircleCheck, Clock, Loader2, MessageCircle } from "lucide-react";
import { Calendar } from "./calendar";
import { btn, inputClass } from "@/components/ui/button";
import { HorarioGrade } from "@/components/ui/horario-grade";
import { formatPrice } from "@/lib/format";
import { MAX_SERVICOS, joinNames, sumLines } from "@/lib/service-lines";
import { capitalize, formatDateLong, formatDuration, startOfMonth, weekdayOf } from "@/lib/time";
import type { PublicService } from "@/lib/types";

interface Props {
  services: PublicService[];
  /** Serviços já marcados ao abrir (vindo de ?servico= na URL). */
  initialServiceIds: string[];
  openWeekdays: number[];
  firstDate: string;
  lastDate: string;
  notice: string;
  /** Exemplo do campo de WhatsApp, com o DDD do negócio (phonePlaceholder). */
  phonePlaceholder: string;
}

type Step = "servico" | "horario" | "dados" | "pronto";

const STEPS: { id: Step; label: string }[] = [
  { id: "servico", label: "Serviço" },
  { id: "horario", label: "Dia e horário" },
  { id: "dados", label: "Seus dados" },
];

export function BookingWizard({ services, initialServiceIds, openWeekdays, firstDate, lastDate, notice, phonePlaceholder }: Props) {
  const [step, setStep] = useState<Step>("servico");
  const [serviceIds, setServiceIds] = useState<string[]>(initialServiceIds);
  const [date, setDate] = useState<string | null>(null);
  const [month, setMonth] = useState(startOfMonth(firstDate));
  const [time, setTime] = useState<string | null>(null);
  const [slots, setSlots] = useState<{ key: string; list: string[] } | null>(null);
  const [slotsError, setSlotsError] = useState(false);
  const [reload, setReload] = useState(0);
  const [days, setDays] = useState<{ key: string; list: string[] } | null>(null);
  const [daysError, setDaysError] = useState(false);
  const [nome, setNome] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [observacao, setObservacao] = useState("");
  const [sending, setSending] = useState(false);
  // Trava síncrona: o estado só atualiza no próximo render, e dois toques rápidos passariam os dois.
  const inFlight = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  // Campo isca (escondido): gente não vê nem preenche; robô preenche e o servidor ignora o pedido.
  const [website, setWebsite] = useState("");

  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // A cada etapa, o foco vai para o título dela: quem usa teclado ou leitor de tela
  // continua do começo da etapa nova em vez de ficar perdido no botão que sumiu.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  // Na ordem em que aparecem no catálogo, que é a ordem do atendimento.
  const selected = services.filter((s) => serviceIds.includes(s.id));
  const total = sumLines(selected);
  const ids = selected.map((s) => s.id).join(",");
  const slotsKey = ids && date ? `${ids}|${date}|${reload}` : null;
  const loadingSlots = slotsKey !== null && slots?.key !== slotsKey && !slotsError;
  const daysKey = ids && step !== "servico" ? `${ids}|${month}|${reload}` : null;
  const loadingDays = daysKey !== null && days?.key !== daysKey && !daysError;

  // Busca os horários livres sempre que mudam os serviços ou o dia.
  useEffect(() => {
    if (!slotsKey) return;
    let cancelled = false;
    fetch(`/api/horarios?data=${date}&servico=${ids}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { horarios: string[] }) => !cancelled && setSlots({ key: slotsKey, list: d.horarios }))
      .catch(() => !cancelled && setSlotsError(true));
    return () => {
      cancelled = true;
    };
  }, [slotsKey, ids, date]);

  // Dias do mês com vaga para a duração total: só eles ficam clicáveis no calendário.
  useEffect(() => {
    if (!daysKey) return;
    let cancelled = false;
    fetch(`/api/disponibilidade?mes=${month.slice(0, 7)}&servico=${ids}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { datas: string[] }) => !cancelled && setDays({ key: daysKey, list: d.datas }))
      .catch(() => !cancelled && setDaysError(true));
    return () => {
      cancelled = true;
    };
  }, [daysKey, ids, month]);

  const isDayEnabled = (d: string) => {
    if (d < firstDate || d > lastDate) return false;
    // Se a consulta falhar, cai na regra simples (dias da semana em que atende); o horário confirma depois.
    if (daysError) return openWeekdays.includes(weekdayOf(d));
    return days?.key === daysKey && days.list.includes(d);
  };

  function toggleService(id: string) {
    setServiceIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < MAX_SERVICOS ? [...cur, id] : cur));
    // Outra duração muda os dias e horários livres: escolhe de novo.
    setDate(null);
    setTime(null);
    setSlotsError(false);
    setDaysError(false);
  }

  function pickDate(d: string) {
    setDate(d);
    setTime(null);
    setSlotsError(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (selected.length === 0 || !date || !time || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/agendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ servicoIds: selected.map((s) => s.id), date, time, nome, whatsapp, email, observacao, website }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setWhatsappUrl(data.whatsappUrl ?? null);
        setLink(data.link ?? null);
        setStep("pronto");
      } else if (res.status === 409) {
        // Alguém pegou o horário enquanto a pessoa preenchia: volta para escolher outro.
        setTime(null);
        setReload((n) => n + 1);
        setStep("horario");
        setError(data.error);
      } else {
        setError(data.error ?? "Não foi possível agendar. Tente de novo.");
      }
    } catch {
      setError("Sem conexão. Verifique a internet e tente de novo.");
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  if (step === "pronto" && selected.length > 0 && date && time) {
    return (
      <div className="animate-fade-up rounded-3xl border border-line bg-surface p-8 text-center shadow-soft">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-success-soft text-success">
          <Check className="size-7" />
        </span>
        <h1 ref={heading} tabIndex={-1} className="mt-4 text-3xl font-semibold outline-none">Horário agendado!</h1>
        <p className="mt-2 text-muted">Guardamos o seu horário. Confira o resumo abaixo.</p>
        <dl className="mx-auto mt-6 max-w-md divide-y divide-line rounded-2xl border border-line bg-bg text-left text-base">
          <div className="flex justify-between gap-4 px-4 py-3">
            <dt className="text-muted">{selected.length === 1 ? "Serviço" : "Serviços"}</dt>
            <dd className="text-right font-semibold">{joinNames(selected)}</dd>
          </div>
          <div className="flex justify-between gap-4 px-4 py-3">
            <dt className="text-muted">Quando</dt>
            <dd className="num text-right font-semibold">
              {capitalize(formatDateLong(date))} às {time}
            </dd>
          </div>
          <div className="flex justify-between gap-4 px-4 py-3">
            <dt className="text-muted">Total</dt>
            <dd className="num text-right font-semibold">
              {formatPrice(total.preco_centavos)} · {formatDuration(total.duracao_minutos)}
            </dd>
          </div>
        </dl>
        {notice && <p className="mx-auto mt-5 max-w-md rounded-2xl bg-surface-2 p-4 text-sm text-muted">{notice}</p>}
        <div className="mt-6 flex flex-col items-center gap-3">
          {whatsappUrl && (
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={btn("whatsapp", "lg")}>
              <MessageCircle className="size-5" /> Avisar pelo WhatsApp
            </a>
          )}
          {link && (
            <Link href={link} className={btn("outline", "md")}>
              Ver meu agendamento
            </Link>
          )}
          <Link href="/" className={btn("ghost", "md")}>
            Voltar ao início
          </Link>
        </div>
      </div>
    );
  }

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  return (
    <div>
      <ol className="mb-6 flex gap-2" aria-label="Etapas">
        {STEPS.map((s, i) => (
          <li key={s.id} className="flex-1" aria-current={i === stepIndex ? "step" : undefined}>
            <div aria-hidden className={`h-1.5 rounded-full ${i <= stepIndex ? "bg-primary" : "bg-line"}`} />
            <p className={`mt-1.5 text-sm ${i === stepIndex ? "font-semibold text-ink" : "text-muted"}`}>{s.label}</p>
          </li>
        ))}
      </ol>

      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {step === "servico" && (
        <section className="animate-fade-up">
          <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">O que você quer agendar?</h1>
          <p className="mt-2 text-sm text-muted">Pode escolher mais de um serviço para o mesmo horário.</p>
          <ul className="mt-5 space-y-3">
            {services.map((s) => {
              const on = serviceIds.includes(s.id);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => toggleService(s.id)}
                    aria-pressed={on}
                    className={`flex w-full items-start gap-4 rounded-2xl border p-4 text-left transition ${
                      on ? "border-primary bg-primary-soft ring-1 ring-primary" : "border-line bg-surface hover:border-primary/50"
                    }`}
                  >
                    {on ? (
                      <CircleCheck className="mt-0.5 size-6 shrink-0 fill-primary text-white" aria-hidden />
                    ) : (
                      <Circle className="mt-0.5 size-6 shrink-0 text-muted/60" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold leading-snug">{s.nome}</span>
                      {s.descricao && <span className="mt-1 block text-[0.9375rem] leading-snug text-muted">{s.descricao}</span>}
                      <span className="mt-1.5 flex items-center gap-1.5 text-sm text-muted">
                        <Clock className="size-3.5" aria-hidden /> {formatDuration(s.duracao_minutos)}
                      </span>
                    </span>
                    <span className="num shrink-0 text-base font-bold text-primary">{formatPrice(s.preco_centavos)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {services.length === 0 && <p className="mt-5 text-muted">Nenhum serviço disponível no momento.</p>}

          <div className="sticky bottom-0 -mx-4 mt-6 border-t border-line bg-bg px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_24px_-16px_rgb(43_29_34/0.25)]">
            {selected.length === 0 ? (
              <p role="status" className="text-sm text-muted">
                Escolha ao menos um serviço para continuar.
              </p>
            ) : (
              <p role="status" className="flex items-baseline justify-between gap-3 text-sm text-muted">
                <span>
                  {selected.length} {selected.length === 1 ? "serviço" : "serviços"} · {formatDuration(total.duracao_minutos)}
                </span>
                <span className="num text-lg font-bold text-ink">{formatPrice(total.preco_centavos)}</span>
              </p>
            )}
            <button
              type="button"
              disabled={selected.length === 0}
              onClick={() => {
                setError(null);
                setStep("horario");
              }}
              className={btn("primary", "lg", "mt-2 w-full")}
            >
              Continuar
            </button>
          </div>
        </section>
      )}

      {step === "horario" && selected.length > 0 && (
        <section className="animate-fade-up">
          <SelectedServices services={selected} onChange={() => setStep("servico")} />
          <h1 ref={heading} tabIndex={-1} className="mt-6 text-3xl font-semibold outline-none">Quando?</h1>
          <div className="mt-5 rounded-3xl border border-line bg-surface p-4 sm:p-6">
            <Calendar
              value={date}
              onChange={pickDate}
              month={month}
              onMonthChange={setMonth}
              isEnabled={isDayEnabled}
              minDate={firstDate}
              maxDate={lastDate}
            />
            {loadingDays && (
              <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted">
                <Loader2 className="size-4 animate-spin" /> Buscando dias com horário livre…
              </p>
            )}
          </div>

          {date && (
            <div className="mt-6">
              <h2 className="text-lg font-semibold">{capitalize(formatDateLong(date))}</h2>
              {loadingSlots ? (
                <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted">
                  <Loader2 className="size-4 animate-spin" /> Buscando horários…
                </p>
              ) : slotsError ? (
                <div role="alert" className="mt-3 rounded-2xl bg-danger-soft p-4 text-sm text-danger">
                  <p>Não foi possível carregar os horários. Tente de novo ou escolha outro dia.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSlotsError(false);
                      setReload((n) => n + 1);
                    }}
                    className={btn("outline", "md", "mt-3")}
                  >
                    Tentar de novo
                  </button>
                </div>
              ) : slots?.list.length ? (
                <HorarioGrade slots={slots.list} value={time ?? ""} onChange={setTime} className="mt-3" />
              ) : (
                <p role="status" className="mt-3 rounded-2xl bg-warn-soft p-4 text-sm text-warn">
                  Nenhum horário livre nesse dia para a duração escolhida. Escolha outra data no calendário.
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={!date || !time}
            onClick={() => {
              setError(null);
              setStep("dados");
            }}
            className={btn("primary", "lg", "mt-8 w-full")}
          >
            Continuar
          </button>
        </section>
      )}

      {step === "dados" && selected.length > 0 && date && time && (
        <form onSubmit={submit} className="animate-fade-up">
          <SelectedServices services={selected} onChange={() => setStep("servico")} />
          <button
            type="button"
            onClick={() => setStep("horario")}
            aria-label={`Trocar dia e horário: ${capitalize(formatDateLong(date))} às ${time}`}
            className="mt-2 flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-4 text-left text-base transition hover:border-primary/50"
          >
            <span className="num font-semibold">
              {capitalize(formatDateLong(date))} às {time}
            </span>
            <span className="shrink-0 text-sm font-semibold text-primary underline underline-offset-4">Trocar</span>
          </button>

          <h1 ref={heading} tabIndex={-1} className="mt-6 text-3xl font-semibold outline-none">Seus dados</h1>
          <div className="mt-5 space-y-4">
            <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label>
                Site (não preencha)
                <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </label>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Nome</span>
              <input required minLength={2} maxLength={80} autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} className={inputClass} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">WhatsApp (com DDD)</span>
              <input
                required
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder={phonePlaceholder}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">
                E-mail <span className="font-normal text-muted">(opcional)</span>
              </span>
              <input type="email" autoComplete="email" maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">
                Observação <span className="font-normal text-muted">(opcional)</span>
              </span>
              <textarea rows={3} maxLength={500} value={observacao} onChange={(e) => setObservacao(e.target.value)} className={inputClass} />
            </label>
          </div>
          {notice && <p className="mt-5 rounded-2xl bg-surface-2 p-4 text-sm text-muted">{notice}</p>}
          <button type="submit" disabled={sending} className={btn("primary", "lg", "mt-6 w-full")}>
            {sending ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />}
            Confirmar agendamento
          </button>
          <p className="mt-3 text-center text-xs text-muted">
            Seus dados servem só para organizar e confirmar este horário.{" "}
            <Link href="/privacidade" className="underline hover:text-ink">
              Privacidade
            </Link>
          </p>
        </form>
      )}
    </div>
  );
}

function SelectedServices({ services, onChange }: { services: PublicService[]; onChange: () => void }) {
  const total = sumLines(services);
  return (
    <button
      type="button"
      onClick={onChange}
      aria-label={`Trocar serviços: ${joinNames(services)}`}
      className="flex min-h-14 w-full items-start justify-between gap-4 rounded-2xl border border-line bg-surface p-4 text-left text-sm transition hover:border-primary/50"
    >
      <span className="min-w-0">
        <span className="block text-base font-semibold leading-snug">{joinNames(services)}</span>
        <span className="num mt-0.5 block text-muted">
          {formatDuration(total.duracao_minutos)} · <strong className="text-ink">{formatPrice(total.preco_centavos)}</strong>
        </span>
      </span>
      <span className="shrink-0 font-semibold text-primary underline underline-offset-4">Trocar</span>
    </button>
  );
}
