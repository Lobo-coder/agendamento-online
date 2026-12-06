/**
 * Grade de horários: um botão por horário livre, um só escolhido por vez. É só a aparência da escolha: quem usa
 * decide quais horários existem (sempre os que o sistema já calcula como livres) e guarda o valor escolhido.
 * 3 colunas no celular, 4 em telas médias e 5 em telas largas; botões com 44 px de altura para o toque.
 */
export function HorarioGrade({
  slots,
  value,
  onChange,
  label = "Horários livres",
  className = "",
}: {
  slots: string[];
  value: string;
  onChange: (time: string) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <div role="group" aria-label={label} className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
        {slots.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onChange(t)}
            aria-pressed={t === value}
            className={`min-h-11 rounded-xl border px-2 text-sm font-semibold transition ${
              t === value ? "border-primary bg-primary text-white shadow-soft" : "border-line bg-surface hover:border-primary"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      <p role="status" className="mt-2 text-sm text-muted">
        {value ? (
          <>
            Horário escolhido: <strong className="text-ink">{value}</strong>
          </>
        ) : (
          "Toque em um horário para escolher."
        )}
      </p>
    </div>
  );
}
