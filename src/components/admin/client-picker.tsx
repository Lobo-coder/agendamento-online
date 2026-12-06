"use client";

import { useState } from "react";
import { UserRound } from "lucide-react";
import { Label } from "@/components/admin/page-title";
import { inputClass } from "@/components/ui/button";
import { formatPhone, normalizeText } from "@/lib/format";

export interface PickerClient {
  id: string;
  nome: string;
  whatsapp: string;
  email: string | null;
}

/**
 * Nome, WhatsApp e e-mail do agendamento manual, com busca nas clientes que já existem (por nome ou
 * telefone). A sugestão mostra o telefone para diferenciar clientes com o mesmo nome. Escolher uma
 * preenche os campos; digitar um WhatsApp novo cadastra uma cliente nova.
 */
export function ClientPicker({ clients, initial, phonePlaceholder }: { clients: PickerClient[]; initial?: PickerClient | null; phonePlaceholder: string }) {
  const [nome, setNome] = useState(initial?.nome ?? "");
  const [whatsapp, setWhatsapp] = useState(initial ? formatPhone(initial.whatsapp) : "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [open, setOpen] = useState(false);

  const term = normalizeText(nome.trim());
  const digits = nome.replace(/\D/g, "");
  const matches =
    term.length >= 2 || digits.length >= 3
      ? clients.filter((c) => normalizeText(c.nome).includes(term) || (digits.length >= 3 && c.whatsapp.includes(digits))).slice(0, 6)
      : [];

  function pick(c: PickerClient) {
    setNome(c.nome);
    setWhatsapp(formatPhone(c.whatsapp));
    setEmail(c.email ?? "");
    setOpen(false);
  }

  return (
    <>
      <div className="relative">
        <Label text="Nome da cliente (busque pelo nome ou telefone)">
          <input
            name="nome"
            required
            minLength={2}
            maxLength={80}
            autoComplete="off"
            value={nome}
            onChange={(e) => {
              setNome(e.target.value);
              setOpen(true);
            }}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            className={inputClass}
            role="combobox"
            aria-expanded={open && matches.length > 0}
            aria-controls="clientes-sugeridas"
          />
        </Label>
        {open && matches.length > 0 && (
          <ul id="clientes-sugeridas" role="listbox" className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl border border-line bg-surface shadow-soft">
            {matches.map((c) => (
              <li key={c.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(c)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-surface-2"
                >
                  <UserRound className="size-4 text-muted" />
                  <span className="flex-1 font-medium">{c.nome}</span>
                  <span className="text-muted">{formatPhone(c.whatsapp)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Label text="WhatsApp">
        <input name="whatsapp" type="tel" required placeholder={phonePlaceholder} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} className={inputClass} />
      </Label>
      <Label text="E-mail (opcional)">
        <input name="email" type="email" maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
      </Label>
    </>
  );
}
