/** Galeria e foto de serviço num Postgres de verdade (PGlite com base e migrações). */
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { migrate } from "../../db/migrate.mjs";

const pg = new PGlite({ extensions: { btree_gist } });

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({
  query: async (text: string, params: unknown[] = []) => (await pg.query(text, params)).rows,
  isConflictError: (e: unknown) => (e as { code?: string })?.code === "23P01",
}));

const { addGalleryPhoto, deleteGalleryPhoto, getServicePhoto, listAllServices, listGallery, listPublicServices, moveGalleryPhoto, updateService } = await import("./data");

beforeAll(async () => {
  await migrate(
    { exec: (sql) => pg.exec(sql), rows: async (sql, params) => (await pg.query(sql, params)).rows as Record<string, unknown>[] },
    { dbDir: path.join(__dirname, "..", "..", "db"), seed: path.join(__dirname, "..", "..", "db", "testes", "seed.sql") },
  );
});

const urls = async () => (await listGallery()).map((f) => f.url);

describe("galeria", () => {
  it("começa vazia; as fotos entram na ordem em que são enviadas", async () => {
    expect(await urls()).toEqual([]);
    for (const n of ["a", "b", "c"]) await addGalleryPhoto(`/fotos/${n}.webp`, n);
    expect(await urls()).toEqual(["/fotos/a.webp", "/fotos/b.webp", "/fotos/c.webp"]);
  });

  it("foto nova entra no fim", async () => {
    await addGalleryPhoto("https://x.public.blob.vercel-storage.com/fotos/nova.webp", "Nova");
    expect((await urls()).at(-1)).toBe("https://x.public.blob.vercel-storage.com/fotos/nova.webp");
  });

  it("sobe e desce trocando com a vizinha; as pontas não saem da lista", async () => {
    const antes = await urls();
    const [primeira, segunda] = await listGallery();
    await moveGalleryPhoto(segunda.id, "up");
    expect((await urls()).slice(0, 2)).toEqual([antes[1], antes[0]]);
    await moveGalleryPhoto(primeira.id, "up"); // já é a segunda: sobe para a primeira de novo
    expect(await urls()).toEqual(antes);
    await moveGalleryPhoto(primeira.id, "up"); // primeira não sobe
    expect(await urls()).toEqual(antes);
    const ultima = (await listGallery()).at(-1)!;
    await moveGalleryPhoto(ultima.id, "down"); // última não desce
    expect(await urls()).toEqual(antes);
  });

  it("apagar devolve a url (para limpar o armazenamento) e some da lista", async () => {
    const [f] = await listGallery();
    expect(await deleteGalleryPhoto(f.id)).toBe(f.url);
    expect(await urls()).not.toContain(f.url);
    expect(await deleteGalleryPhoto(f.id)).toBeNull();
  });
});

describe("foto do serviço", () => {
  it("fica guardada, aparece no site e pode ser tirada", async () => {
    const [s] = await listAllServices();
    expect(s.foto_url).toBeNull();
    const { recursos, id, ...resto } = s;
    await updateService(id, { ...resto, recursos, foto_url: "/uploads/a.webp" });
    expect(await getServicePhoto(id)).toBe("/uploads/a.webp");
    expect((await listPublicServices()).find((p) => p.id === id)?.foto_url).toBe("/uploads/a.webp");
    await updateService(id, { ...resto, recursos, foto_url: null });
    expect(await getServicePhoto(id)).toBeNull();
  });
});
