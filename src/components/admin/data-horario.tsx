"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { inputClass } from "@/components/ui/button";
import { HorarioGrade } from "@/components/ui/horario-grade";

type Status = "choose" | "loading" | "ready" | "error";

/**
 * Data e horário do "Novo agendamento": o horário só oferece o que está LIVRE na data para os serviços marcados
 * (expediente, bloqueios e atendimentos já marcados ficam de fora). Lê os serviços e a data do próprio formulário
 * e atualiza sozinho quando ELES mudam e depois que um agendamento é criado. Escolher o horário (ou digitar o
 * nome, o WhatsApp…) não recarrega nada: a escolha não se perde.
 */
export function DataHorario({ defaultDate }: { defaultDate: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>("choose");
  const [slots, setSlots] = useState<string[]>([]);
  const [time, setTime] = useState("");
  const seq = useRef(0);

  const load = useCallback(async () => {
    const form = root.current?.closest("form");
    if (!form) return;
    const fd = new FormData(form);
    const servicos = fd.getAll("servicoIds").map(String);
    const date = String(fd.get("date") ?? "");
    const mine = ++seq.current;
    if (servicos.length === 0 || !date) {
      setSlots([]);
      setTime("");
      return setStatus("choose");
    }
    setStatus("loading");
    try {
      const res = await fetch(`/api/admin/horarios-livres?date=${encodeURIComponent(date)}&servico=${servicos.join(",")}`, { cache: "no-store" });
      const body = (await res.json()) as { slots?: string[] };
      if (mine !== seq.current) return; // chegou uma resposta mais nova
      if (!res.ok || !body.slots) {
        setSlots([]);
        setTime("");
        return setStatus("error");
      }
      setSlots(body.slots);
      setTime((t) => (body.slots!.includes(t) ? t : "")); // mantém a escolha se o horário continua livre
      setStatus("ready");
    } catch {
      if (mine === seq.current) {
        setSlots([]);
        setTime("");
        setStatus("error");
      }
    }
  }, []);

  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    // Só serviços e data mexem na lista de horários livres.
    const onChange = (e: Event) => {
      const el = e.target as HTMLInputElement | null;
      if (el?.name === "servicoIds" || el?.name === "date") void load();
    };
    // O formulário volta ao início depois de um agendamento criado (reset): limpa e recarrega, o horário usado já saiu.
    const onReset = () => {
      setTime("");
      setTimeout(() => void load(), 600);
    };
    form.addEventListener("change", onChange);
    form.addEventListener("reset", onReset);
    void load();
    return () => {
      form.removeEventListener("change", onChange);
      form.removeEventListener("reset", onReset);
    };
  }, [load]);

  const hasSlots = slots.length > 0;
  const placeholder =
    status === "choose" ? "Escolha o serviço e a data" : status === "loading" ? "Buscando horários..." : status === "error" ? "Não consegui buscar os horários" : "Sem horário livre nessa data";

  return (
    <div ref={root} className="grid gap-4 sm:col-span-2">
      <label className="block sm:max-w-xs">
        <span className="mb-1.5 block text-sm font-medium">Data</span>
        <input type="date" name="date" required defaultValue={defaultDate} className={inputClass} />
      </label>
      <div>
        <span className="mb-1.5 block text-sm font-medium">Horário</span>
        {/* Campo escondido (mas focável) que leva o horário no formulário e faz o navegador exigir a escolha. */}
        <input name="time" value={hasSlots ? time : ""} onChange={() => {}} required tabIndex={-1} aria-hidden="true" className="sr-only" />
        {hasSlots ? (
          <HorarioGrade slots={slots} value={time} onChange={setTime} label="Horários livres" />
        ) : (
          <p role="status" className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
            {placeholder}
          </p>
        )}
        {status === "ready" && !hasSlots && <span className="mt-1 block text-xs text-muted">Dia lotado, fechado ou bloqueado. Tente outra data, ou outro serviço mais curto.</span>}
      </div>
    </div>
  );
}
