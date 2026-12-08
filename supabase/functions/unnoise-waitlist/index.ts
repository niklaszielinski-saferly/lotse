// Unnoise Warteliste: Eintrag mit Double-Opt-in, Bestaetigung, Austragen.
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2 });
let RESEND = Deno.env.get("UNNOISE_RESEND_API_KEY") ?? "";
async function resendKey() {
  if (RESEND) return RESEND;
  // Sende-Key; falls nicht hinterlegt, der Full-Access-Key fuer Events.
  const r = await sql`select name, decrypted_secret from vault.decrypted_secrets where name in ('unnoise_resend_api_key','unnoise_resend_events_key') order by name limit 1`;
  RESEND = r[0]?.decrypted_secret ?? "";
  return RESEND;
}
const SITE = "https://unnoise.app";
const FROM = "Unnoise <hello@unnoise.app>";
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,24}$/;

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function sha256(t: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function token() {
  const a = new Uint8Array(24); crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function mailHtml(source: string, link: string, out: string) {
  const extra = source === "checklisten"
    ? "Nach der Bestätigung kannst du beide Checklisten direkt laden."
    : "Nach der Bestätigung bist du auf der Warteliste und bekommst deinen persönlichen Einladungslink.";
  return `<!doctype html><html lang="de"><body style="margin:0;background:#FBFBFD;font-family:Inter,Helvetica,Arial,sans-serif;color:#16181F">
<div style="max-width:520px;margin:0 auto;padding:40px 24px">
<p style="font-size:15px;margin:0 0 28px;color:#5A5E6B">Unnoise</p>
<h1 style="font-family:Georgia,serif;font-weight:400;font-size:34px;line-height:1.1;margin:0 0 16px">Einmal bestätigen, dann ist Ruhe.</h1>
<p style="font-size:16px;line-height:1.6;margin:0 0 24px">Bitte bestätige deine E-Mail-Adresse. ${extra}</p>
<p style="margin:0 0 32px"><a href="${link}" style="display:inline-block;background:#16181F;color:#FBFBFD;text-decoration:none;padding:14px 24px;border-radius:999px;font-weight:500">Adresse bestätigen</a></p>
<p style="font-size:13px;line-height:1.6;color:#5A5E6B;margin:0">Du hast dich nicht eingetragen? Dann ignorier diese Mail einfach, ohne Bestätigung speichern wir nichts dauerhaft.<br><br>Saferly UG (haftungsbeschränkt) i. G. · <a href="${SITE}/impressum" style="color:#5A5E6B">Impressum</a> · <a href="${SITE}/datenschutz" style="color:#5A5E6B">Datenschutz</a> · <a href="${out}" style="color:#5A5E6B">Austragen</a></p>
</div></body></html>`;
}

async function sendMail(to: string, source: string, link: string, out: string) {
  const key = await resendKey();
  if (!key) throw new Error("mail_not_configured");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM, to: [to], reply_to: "hello@unnoise.app",
      subject: source === "checklisten" ? "Deine Checklisten: bitte kurz bestätigen" : "Bitte bestätige deinen Platz bei Unnoise",
      html: mailHtml(source, link, out),
      text: `Bitte bestätige deine E-Mail-Adresse: ${link}\n\nDu hast dich nicht eingetragen? Dann ignorier diese Mail.`,
    }),
  });
  if (!r.ok) throw new Error("mail_failed_" + r.status);
}

// Resend-Automation "Warteliste Unnoise": Event bei erster Bestaetigung, Abmeldung bei Austragen.
// Events und Kontakte brauchen einen Resend-Key mit vollem Zugriff (Vault: unnoise_resend_events_key).
let EVENTS_KEY = "";
async function eventsKey() {
  if (EVENTS_KEY) return EVENTS_KEY;
  const r = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'unnoise_resend_events_key' limit 1`;
  EVENTS_KEY = r[0]?.decrypted_secret ?? "";
  return EVENTS_KEY || await resendKey();
}
async function resendCall(path: string, method: string, body: unknown) {
  try {
    const key = await eventsKey();
    if (!key) return 0;
    const r = await fetch("https://api.resend.com" + path, {
      method, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (!r.ok) console.error("resend", path, r.status, (await r.text()).slice(0, 300));
    return r.status;
  } catch (e) { console.error("resend", path, e); return 0; }
}
const SELFTEST = Deno.env.get("UNNOISE_SELFTEST") ?? "";

Deno.serve(async (req) => {
  if (req.method === "GET" && SELFTEST && new URL(req.url).searchParams.get("selftest") === SELFTEST) {
    const st = await resendCall("/events/send", "POST", { event: "unnoise.selftest", email: "hello@unnoise.app", payload: {} });
    return json({ status: st });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b: Record<string, string> = {};
  try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const action = b.action ?? "signup";
  try {
    if (action === "signup") {
      if (b.website) return json({ ok: true }); // honeypot
      const email = String(b.email ?? "").trim().slice(0, 254);
      if (!EMAIL_RE.test(email)) return json({ error: "email" }, 400);
      const source = b.source === "checklisten" ? "checklisten" : "warteliste";
      const ref = /^[a-z0-9]{8}$/.test(b.ref ?? "") ? b.ref : null;
      await sql`delete from unnoise_private.waitlist where status = 'pending' and created_at < now() - interval '30 days'`;
      const t = token(); const h = await sha256(t);
      const rows = await sql`
        insert into unnoise_private.waitlist (email, source, referred_by, confirm_token_hash, last_mail_at)
        values (${email}, ${source}, ${ref}, ${h}, now())
        on conflict (email_norm) do update set
          confirm_token_hash = excluded.confirm_token_hash,
          source = case when unnoise_private.waitlist.status = 'confirmed' then unnoise_private.waitlist.source else excluded.source end,
          last_mail_at = now()
        where unnoise_private.waitlist.last_mail_at < now() - interval '2 minutes'
        returning status`;
      if (rows.length === 0) return json({ ok: true, throttled: true });
      await sendMail(email, source, `${SITE}/bestaetigen?t=${t}`, `${SITE}/austragen?t=${t}`);
      return json({ ok: true });
    }
    if (action === "confirm") {
      const t = String(b.token ?? ""); if (t.length < 20) return json({ error: "token" }, 400);
      const h = await sha256(t);
      const rows = await sql`
        with prev as (select id, status from unnoise_private.waitlist where confirm_token_hash = ${h} and status <> 'unsubscribed')
        update unnoise_private.waitlist w set status = 'confirmed', confirmed_at = coalesce(w.confirmed_at, now())
        from prev where w.id = prev.id
        returning w.ref_code, w.source, w.email, prev.status as prev_status`;
      if (!rows.length) return json({ error: "token" }, 404);
      if (rows[0].prev_status === "pending" && rows[0].source === "warteliste") {
        await resendCall("/events/send", "POST", {
          event: "waitlist.confirmed", email: rows[0].email,
          payload: { referral_url: `${SITE}/?von=${rows[0].ref_code}` },
        });
      }
      const [{ n }] = await sql`select count(*)::int as n from unnoise_private.waitlist where referred_by = ${rows[0].ref_code} and status = 'confirmed'`;
      return json({ ok: true, ref: rows[0].ref_code, source: rows[0].source, invited: n });
    }
    if (action === "unsubscribe") {
      const t = String(b.token ?? ""); if (t.length < 20) return json({ error: "token" }, 400);
      const h = await sha256(t);
      const rows = await sql`delete from unnoise_private.waitlist where confirm_token_hash = ${h} returning id, email`;
      if (!rows.length) return json({ error: "token" }, 404);
      await resendCall("/contacts/" + encodeURIComponent(rows[0].email), "PATCH", { unsubscribed: true });
      return json({ ok: true });
    }
    return json({ error: "action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "server" }, 500);
  }
});
