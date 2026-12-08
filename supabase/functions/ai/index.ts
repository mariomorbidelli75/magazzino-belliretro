// Funzione "ai": riceve testo + foto dall'app e chiede a Claude (API Anthropic)
// di scrivere l'annuncio. La chiave API resta su Supabase (segreto ANTHROPIC_API_KEY)
// e non arriva mai nel browser. Solo l'utente autorizzato può usarla.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  // chi chiama deve essere l'utente proprietario del magazzino
  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: { user } } = await sb.auth.getUser();
  const owner = (Deno.env.get("OWNER_EMAIL") ?? "mario.morbidelli@gmail.com").toLowerCase();
  if (!user || (user.email ?? "").toLowerCase() !== owner) return json({ error: "unauthorized" }, 401);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "no_key" }, 500);

  let body: { prompt?: string; images?: { media_type: string; data: string }[] };
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const prompt = String(body.prompt ?? "").slice(0, 20000);
  const images = (body.images ?? []).slice(0, 4).filter((i) => /^image\/(jpeg|png|webp|gif)$/.test(i.media_type));
  if (!prompt) return json({ error: "bad_request" }, 400);

  const content = [
    ...images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.media_type, data: i.data } })),
    { type: "text", text: prompt },
  ];
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-4-5",
      max_tokens: 4000,
      messages: [{ role: "user", content }],
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: "anthropic", message: j?.error?.message ?? `Errore ${r.status}` }, r.status === 429 ? 429 : 502);
  const text = (j.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
  return json({ text });
});
