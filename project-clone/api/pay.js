// KHQR Pay proxy.
//
// The browser never sees the KHQR secret key: it posts an action here and this
// function talks to https://khqrpay.site with the key from the environment.
//
// Env on Vercel: KHQR_API_KEY
//
// Actions (POST JSON):
//   { action: "create", amount }  -> new Bakong KHQR (passes the API reply through)
//   { action: "status", id }      -> { ok, payment: { id, status, amount } }

const KHQR_API = "https://khqrpay.site/api/v1";

// Cloudflare in front of khqrpay.site rejects requests without a normal
// browser signature (403 / error 1010), so server-side calls must look like one.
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

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "Use POST." });
  }

  const key = process.env.KHQR_API_KEY || "";
  if (!key) {
    return send(res, 500, { ok: false, error: "Server is missing KHQR_API_KEY." });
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

  const action = String(body.action || "").toLowerCase();

  try {
    if (action === "create") {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0.01 || amount > 10000) {
        return send(res, 400, { ok: false, error: "Invalid amount." });
      }

      const response = await fetch(`${KHQR_API}/bakong/create`, {
        method: "POST",
        headers: khqrHeaders(key),
        body: JSON.stringify({ amount }),
        cache: "no-store",
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        return send(res, response.status === 400 ? 400 : 502, {
          ok: false,
          error: data?.msg || "Could not create the QR.",
        });
      }
      return send(res, 200, data);
    }

    if (action === "status") {
      const id = String(body.id || "").replace(/\D/g, "");
      if (!/^\d{6,20}$/.test(id)) {
        return send(res, 400, { ok: false, error: "Invalid payment id." });
      }

      const response = await fetch(`${KHQR_API}/payment?id=${id}`, {
        headers: khqrHeaders(key),
        cache: "no-store",
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        return send(res, 502, { ok: false, error: "Could not read the payment." });
      }

      const payment = data.payment || {};
      return send(res, 200, {
        ok: true,
        payment: {
          id: payment.id,
          status: payment.status,
          amount: payment.amount,
          expires_at: payment.expires_at,
        },
      });
    }

    return send(res, 400, { ok: false, error: "Unknown action." });
  } catch (error) {
    console.error("pay:", error);
    return send(res, 502, { ok: false, error: "Payment service unavailable." });
  }
};
