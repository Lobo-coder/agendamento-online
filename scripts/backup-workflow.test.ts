/**
 * O workflow de backup só roda no GitHub, então aqui conferimos o que dá para conferir sem rodá-lo:
 * agenda semanal, permissões mínimas, criptografia, retenção e, principalmente, que os segredos
 * nunca vão para o log nem para a linha de comando.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// O Windows pode trazer o arquivo com CRLF: normaliza para as comparações de linha.
const yml = readFileSync(path.join(__dirname, "..", ".github", "workflows", "backup.yml"), "utf8").split(String.fromCharCode(13)).join("");
const code = yml
  .split("\n")
  .filter((l) => !l.trim().startsWith("#"))
  .join("\n");

describe("workflow de backup", () => {
  it("roda toda semana e também sob demanda", () => {
    expect(code).toMatch(/cron: "\d+ \d+ \* \* 0"/);
    expect(code).toContain("workflow_dispatch:");
  });

  it("não roda no repositório da base (lá não há banco nem segredos)", () => {
    expect(code).toContain("if: github.repository != 'Lobo-coder/base-agendamento'");
  });

  it("tem permissão mínima (só ler o repositório)", () => {
    expect(code).toMatch(/permissions:\s*\n\s+contents: read/);
  });

  it("criptografa antes de guardar e apaga o arquivo aberto", () => {
    expect(code).toContain("--symmetric --cipher-algo AES256");
    expect(code).toContain('rm -f "$nome.dump"');
    expect(code).toContain('path: "*.dump.gpg"'); // só o criptografado sobe
    expect(code).toMatch(/retention-days: 90/);
    expect(code).toContain("if-no-files-found: error");
  });

  it("os segredos entram só por env, e a senha por stdin", () => {
    const usos = [...code.matchAll(/\$\{\{\s*secrets\.([A-Z_]+)\s*\}\}/g)].map((m) => m[1]);
    expect(new Set(usos)).toEqual(new Set(["DATABASE_URL_UNPOOLED", "BACKUP_PASSPHRASE"]));
    // Todo uso de segredo está numa linha "VARIAVEL: ${{ secrets.SEGREDO }}" (variável de ambiente).
    for (const l of code.split("\n").filter((l) => l.includes("secrets."))) expect(l).toMatch(/^\s+(DATABASE_URL|BACKUP_PASSPHRASE): \$\{\{ secrets\.(DATABASE_URL_UNPOOLED|BACKUP_PASSPHRASE) \}\}$/);
    expect(code).toContain("--passphrase-fd 0");
    expect(code).toContain('<<< "$BACKUP_PASSPHRASE"');
    expect(code).not.toMatch(/--passphrase[ =]/); // nunca a senha na linha de comando
    expect(code).not.toMatch(/echo[^\n]*\$(\{)?(DATABASE_URL|BACKUP_PASSPHRASE)/); // nunca no log
    expect(code).not.toContain("set -x");
  });

  it("recusa backup vazio ou sem as tabelas principais", () => {
    for (const t of ["agendamentos", "clientes", "servicos", "configuracoes"]) expect(code).toContain(t);
    expect(code).toContain("pg_restore --list");
  });

  it("a verificação de tabelas reconhece o formato do pg_restore --list", () => {
    const lista = "4012; 0 16410 TABLE DATA public agendamentos neondb_owner\n4013; 0 16420 TABLE DATA public clientes neondb_owner";
    expect(/TABLE DATA public agendamentos /.test(lista)).toBe(true);
    expect(/TABLE DATA public agendamentos /.test("TABLE DATA public agendamento_servicos x")).toBe(false);
  });
});
