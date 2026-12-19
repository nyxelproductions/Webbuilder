import { createClient } from "npm:@supabase/supabase-js@2";

const DAILY_LIMIT = 200_000; // Tokens pro Account und Tag
const MAX_OUTPUT_TOKENS = 4000;
const AI_BASE_URL = Deno.env.get("AI_BASE_URL") ?? "https://integrate.api.nvidia.com/v1";
const AI_MODEL = Deno.env.get("AI_MODEL") ?? "meta/llama-3.3-70b-instruct";

const SYSTEM_PROMPT = `Du hilfst beim Erstellen EINER einzigen Website.
Antworte NUR mit einem vollständigen HTML-Dokument (<!DOCTYPE html> ... </html>), inklusive CSS im <style>-Tag.
Keine JavaScript-Frameworks, keine externen Abhängigkeiten außer Google Fonts.
Bearbeite die bestehende Seite, wenn eine vorhanden ist. Lehne Anfragen für andere Seiten höflich ab, indem du die bestehende Seite unverändert zurückgibst.`;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Nutzer aus dem JWT ermitteln
  const token = req.headers.get("authorization")?.replace("Bearer ", "") ?? "";
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json({ error: "unauthorized" }, 401);
  const userId = userData.user.id;

  const body = await req.json().catch(() => null);
  const message: string = (body?.message ?? "").toString().slice(0, 2000);
  if (!message) return json({ error: "empty_message" }, 400);

  const today = new Date().toISOString().slice(0, 10);

  // Tageslimit prüfen
  const { data: usage } = await admin
    .from("token_usage")
    .select("used")
    .eq("user_id", userId)
    .eq("day", today)
    .maybeSingle();
  const used = usage?.used ?? 0;
  if (used >= DAILY_LIMIT) return json({ error: "daily_limit", used, limit: DAILY_LIMIT }, 429);

  // Genau eine Seite pro Nutzer: anlegen, falls nötig
  let { data: site } = await admin
    .from("sites")
    .select("id, html")
    .eq("user_id", userId)
    .maybeSingle();
  if (!site) {
    const { data: created, error } = await admin
      .from("sites")
      .insert({ user_id: userId })
      .select("id, html")
      .single();
    if (error) return json({ error: "site_create_failed" }, 500);
    site = created;
  }

  // KI-Anfrage
  const aiRes = await fetch(`${AI_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${Deno.env.get("AI_API_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: AI_MODEL,
      max_tokens: MAX_OUTPUT_TOKENS,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Aktuelle Seite:\n${site.html || "(leer)"}\n\nWunsch:\n${message}` },
      ],
    }),
  });
  if (!aiRes.ok) return json({ error: "ai_error", status: aiRes.status }, 502);
  const ai = await aiRes.json();

  // HTML aus der Antwort ziehen (Code-Fences entfernen)
  let html: string = ai.choices?.[0]?.message?.content ?? "";
  html = html.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/, "").trim();
  if (!/<html[\s>]/i.test(html)) return json({ error: "invalid_html" }, 422);

  // Verbrauch atomar verbuchen
  const spent = (ai.usage?.total_tokens ?? 0) as number;
  await admin.rpc("add_token_usage", { p_user: userId, p_day: today, p_amount: spent });

  await admin.from("sites").update({ html, updated_at: new Date().toISOString() }).eq("id", site.id);

  return json({ html, used: used + spent, limit: DAILY_LIMIT });
});
