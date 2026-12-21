// JEJEMETHOD — turn a paid KHQR checkout into a redeem code the app accepts.
//
// The desktop app redeems codes through the `redeem_code` RPC in Supabase, so
// this function does NOT invent its own code format: it verifies the payment
// with KHQR Pay and inserts a normal row into `redeem_codes` (kind = 'plan').
// That means the existing app flow (top bar → Redeem code) works unchanged,
// `max_uses = 1` allows exactly one account, and the app's HWID lock keeps
// that account on one PC.
//
// Required env vars on Vercel:
//   KHQR_API_KEY               secret key from https://khqrpay.site/dashboard
//   SUPABASE_URL               https://<project>.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY  service / secret key (server side only!)
//
// Actions (POST JSON):
//   { action: "issue",  paymentId }            -> creates (or reuses) the code
//   { action: "verify", code }                 -> checks a code without using it

const KHQR_API = "https://khqrpay.site/api/v1";

// Cloudflare in front of khqrpay.site rejects requests without a normal browser
// signature (403 / error 1010), so server-side calls must look like one.
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function khqrHeaders(key) {
  return {
    Authorization: `Bearer ${key}`,
    "User-Agent": UA,
    Accept: "application/json",
    "Content-Type": "application/json",
    Origin: "https://khqrpay.site",
    Referer: "https://khqrpay.site/",
  };
}

// The app stores Premium as "unlimited" (see supabase_plans_redeem.sql).
// Amounts must match the site exactly; days sets users.plan_expires_at.
const PLANS = [
  { amount: 4.99, plan: "unlimited", label: "Premium", days: 30 },
  { amount: 2, plan: "plus", label: "Plus", days: 30 },
];
const MAX_USES = 1;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CREDITS_PER_DOLLAR = 100;
const MIN_TOPUP_CREDITS = 100;
const MAX_TOPUP_CREDITS = 50000;

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return url && key ? { url, key } : null;
}

async function supabase(path, options = {}) {
  const config = supabaseConfig();
  if (!config) throw new Error("Supabase is not configured");

  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    cache: "no-store",
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { ok: response.ok, status: response.status, data };
}

function planForAmount(amount) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return null;
  return PLANS.find((plan) => Math.abs(plan.amount - value) < 0.005) || null;
}

function planForName(name) {
  const value = String(name || "").trim().toLowerCase();
  if (!value) return null;
  return PLANS.find((plan) => plan.label.toLowerCase() === value || plan.plan === value) || null;
}

function normaliseCredits(value) {
  const credits = Math.round(Number(value));
  if (!Number.isFinite(credits)) return null;
  if (credits < MIN_TOPUP_CREDITS || credits > MAX_TOPUP_CREDITS) return null;
  if (credits % 100 !== 0) return null;
  return credits;
}

function amountForCredits(credits) {
  return Number((credits / CREDITS_PER_DOLLAR).toFixed(2));
}

async function paidPayment(id) {
  const key = process.env.KHQR_API_KEY || "";
  if (!key) throw new Error("Missing KHQR_API_KEY");

  const response = await fetch(`${KHQR_API}/payment?id=${encodeURIComponent(id)}`, {
    headers: khqrHeaders(key),
    cache: "no-store",
  });
  if (!response.ok) return null;

  const data = await response.json().catch(() => null);
  const payment = data?.payment;
  if (!payment || String(payment.id) !== String(id)) return null;
  if (payment.status !== "Paid") return null;
  return payment;
}

function randomCode() {
  const pick = () =>
    Array.from({ length: 4 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join("");
  return `JEJE-${pick()}-${pick()}`;
}

function ownerTag(paymentId) {
  return `web:${paymentId}`;
}

async function findExisting(paymentId) {
  const query = `redeem_codes?select=code,kind,credits,plan,plan_days,uses,max_uses,active&created_by=eq.${encodeURIComponent(ownerTag(paymentId))}&limit=1`;
  const { ok, data } = await supabase(query);
  if (!ok || !Array.isArray(data) || !data.length) return null;
  return data[0];
}

async function createCode(entry, paymentId) {
  let lastError = null;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = randomCode();
    const { ok, status, data } = await supabase("redeem_codes", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify([
        {
          code,
          kind: entry.kind,
          credits: entry.kind === "credits" ? entry.credits : 0,
          plan: entry.kind === "plan" ? entry.plan : null,
          plan_days: entry.kind === "plan" ? entry.days : 0,
          max_uses: MAX_USES,
          active: true,
          created_by: ownerTag(paymentId),
        },
      ]),
    });

    if (ok && Array.isArray(data) && data[0]) return data[0];
    lastError = data?.message || `Supabase ${status}`;
    if (status !== 409) break;
  }

  throw new Error(lastError || "Could not save the code.");
}

function planLabel(planKey) {
  const match = PLANS.find((plan) => plan.plan === planKey);
  return match ? match.label : planKey;
}

function serialise(row) {
  const isCredits = row.kind === "credits" || (!row.plan && Number(row.credits) > 0);
  return {
    ok: true,
    kind: isCredits ? "credits" : "plan",
    code: row.code,
    plan: isCredits ? "Credit top-up" : planLabel(row.plan),
    planCode: row.plan || null,
    planDays: row.plan_days || 0,
    credits: Number(row.credits) || 0,
    uses: row.uses,
    maxUses: row.max_uses,
    devices: 1,
  };
}

async function issue(body, res) {
  const paymentId = String(body.paymentId || "").replace(/\D/g, "");
  if (!/^\d{6,20}$/.test(paymentId)) {
    return send(res, 400, { ok: false, error: "Missing payment id." });
  }

  const existing = await findExisting(paymentId);
  if (existing) return send(res, 200, serialise(existing));

  const payment = await paidPayment(paymentId);
  if (!payment) {
    return send(res, 402, { ok: false, error: "Payment is not complete yet." });
  }

  const kind = String(body.kind || "plan").toLowerCase();

  if (kind === "credits") {
    const credits = normaliseCredits(body.credits);
    if (!credits) {
      return send(res, 400, { ok: false, error: "Invalid credit amount." });
    }
    const expected = amountForCredits(credits);
    if (Math.abs(Number(payment.amount) - expected) > 0.005) {
      return send(res, 400, { ok: false, error: "This payment does not match the credit top-up." });
    }
    const row = await createCode({ kind: "credits", credits }, paymentId);
    return send(res, 200, serialise(row));
  }

  const requestedPlan = planForName(body.plan);
  const plan = requestedPlan || planForAmount(payment.amount);
  if (!plan) {
    return send(res, 400, { ok: false, error: "This payment does not match a plan." });
  }
  if (Math.abs(Number(payment.amount) - plan.amount) > 0.005) {
    return send(res, 400, { ok: false, error: "This payment does not match the selected plan." });
  }

  const row = await createCode({ kind: "plan", ...plan }, paymentId);
  return send(res, 200, serialise(row));
}

async function verify(body, res) {
  const code = String(body.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,40}$/.test(code)) {
    return send(res, 400, { ok: false, valid: false, error: "Enter a code." });
  }

  const query = `redeem_codes?select=code,kind,credits,plan,plan_days,uses,max_uses,active,expires_at&code=eq.${encodeURIComponent(code)}&limit=1`;
  const { ok, data } = await supabase(query);
  if (!ok) return send(res, 502, { ok: false, valid: false, error: "Code service unavailable." });

  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return send(res, 404, { ok: false, valid: false, error: "Invalid redeem code." });

  const expired = row.expires_at ? Date.parse(row.expires_at) <= Date.now() : false;
  const exhausted = row.uses >= row.max_uses;
  const valid = row.active && !expired && !exhausted;

  return send(res, 200, {
    ...serialise(row),
    valid,
    used: exhausted,
    expired,
    disabled: !row.active,
    error: valid ? null : exhausted ? "This code has been used." : expired ? "This code has expired." : "This code is disabled.",
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "Use POST." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  if (!body || typeof body !== "object") body = {};

  if (!supabaseConfig()) {
    return send(res, 500, { ok: false, error: "Server is missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY." });
  }

  const action = String(body.action || "").toLowerCase();

  try {
    if (action === "issue") return await issue(body, res);
    if (action === "verify") return await verify(body, res);
    return send(res, 400, { ok: false, error: "Unknown action." });
  } catch (error) {
    console.error("redeem:", error);
    return send(res, 502, { ok: false, error: "Redeem service unavailable." });
  }
};
