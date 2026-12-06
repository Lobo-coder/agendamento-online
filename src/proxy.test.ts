import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "./proxy";

const req = (cookie?: string) => new NextRequest("https://site.test/admin/servicos", { headers: cookie ? { cookie } : {} });

describe("proxy do painel", () => {
  it("sem sessão, vai para o login", () => {
    const r = proxy(req());
    expect(r.status).toBe(307);
    expect(r.headers.get("location")).toBe("https://site.test/admin/login");
  });

  it("com o cookie de sessão (http, https ou dividido em partes), segue", () => {
    for (const c of ["authjs.session-token=x", "__Secure-authjs.session-token=x", "__Secure-authjs.session-token.0=x"]) {
      expect(proxy(req(c)).headers.get("location")).toBeNull();
    }
  });

  it("cookie com nome parecido não vale", () => {
    expect(proxy(req("authjs.session-token-falso=x")).status).toBe(307);
  });

  it("não roda na tela de login", () => {
    const [, resto] = config.matcher;
    expect(new RegExp(`^/admin/${resto.slice("/admin/".length)}$`).test("/admin/login")).toBe(false);
    expect(new RegExp(`^/admin/${resto.slice("/admin/".length)}$`).test("/admin/servicos")).toBe(true);
  });
});
