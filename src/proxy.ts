import { NextResponse, type NextRequest } from "next/server";

/**
 * Checagem rápida do painel: sem o cookie de sessão do Auth.js, nem chega a renderizar /admin e vai
 * direto para o login. É só uma checagem otimista (não abre o banco nem valida o e-mail): quem decide
 * de verdade é requireAdmin(), no layout do painel e em toda server action.
 */
export function proxy(request: NextRequest) {
  // "authjs.session-token" em http, "__Secure-authjs.session-token" em https; sessão grande vira ".0", ".1"…
  const temSessao = request.cookies.getAll().some((c) => /^(__Secure-)?authjs\.session-token(\.\d+)?$/.test(c.name));
  if (temSessao) return NextResponse.next();
  return NextResponse.redirect(new URL("/admin/login", request.url));
}

export const config = {
  // tudo em /admin, menos a própria tela de login
  matcher: ["/admin", "/admin/((?!login).*)"],
};
