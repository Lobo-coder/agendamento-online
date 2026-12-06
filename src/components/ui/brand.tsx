import Link from "next/link";

/**
 * Marca de exemplo da base: só o nome do negócio (vem de Ajustes), sem imagem.
 * Cada cliente troca por um logo próprio (public/logo.png etc.).
 * `tone="dark"` é para as faixas escuras (texto claro); `size="lg"` é a versão maior.
 */
export function Logo({ name, size = "sm", tone = "light" }: { name: string; size?: "sm" | "lg"; tone?: "light" | "dark" }) {
  return (
    <span
      className={`font-display leading-none ${size === "lg" ? "text-4xl" : "text-2xl"} ${tone === "dark" ? "text-white" : "text-ink"}`}
    >
      {name}
    </span>
  );
}

export function Brand({ name, href = "/", tone }: { name: string; href?: string; tone?: "light" | "dark" }) {
  return (
    // Sem aria-label: o nome acessível vem do texto visível do logo (rótulo e texto visível precisam coincidir).
    <Link href={href} title={name} className="flex min-h-11 items-center">
      <Logo name={name} tone={tone} />
    </Link>
  );
}
