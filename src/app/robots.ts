import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// O painel, as APIs e o link pessoal de cada agendamento não entram nos buscadores.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/agendamento/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
