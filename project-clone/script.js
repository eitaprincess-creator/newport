// Project page: download and KHQR checkout.
// When embedded in the portfolio, blend into the host page's background
// and report the content height so the iframe fits without inner scrolling.
if (window.self !== window.top) {
  document.documentElement.classList.add("is-embedded");

  let lastReported = 0;
  const reportHeight = () => {
    const height = Math.ceil(
      Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)
    );
    if (!height || height === lastReported) return;
    lastReported = height;
    window.parent.postMessage({ type: "jejemethod:height", height }, "*");
  };

  window.addEventListener("load", reportHeight);
  if ("ResizeObserver" in window) {
    new ResizeObserver(reportHeight).observe(document.body);
  }
  reportHeight();
}

const downloadBtn = document.getElementById("downloadBtn");
const downloadUrl = (downloadBtn?.dataset.downloadUrl || "").trim();

const payModal = document.getElementById("payModal");
const payCard = payModal?.querySelector(".pay-card");
const payTitle = document.getElementById("payTitle");
const payAmount = document.getElementById("payAmount");
const payPeriod = document.getElementById("payPeriod");
const payQrWrap = document.getElementById("payQrWrap");
const payQr = document.getElementById("payQr");
const payStatus = document.getElementById("payStatus");
const payTimer = document.getElementById("payTimer");
const payCheckout = document.getElementById("payCheckout");
const payRetry = document.getElementById("payRetry");
const payDownload = document.getElementById("payDownload");
const payReceipt = document.getElementById("payReceipt");
const payClose = document.getElementById("payClose");
const payRedeem = document.getElementById("payRedeem");
const redeemCode = document.getElementById("redeemCode");
const redeemCopy = document.getElementById("redeemCopy");
const redeemNote = document.getElementById("redeemNote");

// KHQR Pay calls go through /api/pay so the API key stays on the server.
const PAY_API = "/api/pay";
const KHQR_POLL_MS = 5000;

const payState = {
  id: null,
  name: "",
  amount: 0,
  period: "",
  kind: "plan",
  credits: 0,
  expires: 0,
  planDays: 30,
  paidAt: 0,
  poll: 0,
  tick: 0,
  trigger: null,
};

let payRequest = 0;

let toastTimer = 0;

function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2800);
}

function goToDownload() {
  if (!downloadUrl) {
    showToast("Download link coming soon");
    return;
  }
  // Use a real download link instead of window.open, which popup
  // blockers often block inside an iframe.
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = downloadUrl.split("/").pop().split("?")[0] || "JejeMethod.exe";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/* ---------- Redeem code ---------- */

const REDEEM_API = "/api/redeem";
let redeemRequest = 0;

function resetRedeem() {
  redeemRequest += 1;
  if (!payRedeem) return;
  payRedeem.hidden = true;
  payRedeem.classList.remove("is-error");
  if (redeemCode) redeemCode.textContent = "—";
  if (redeemNote) redeemNote.textContent = "Any device · activate once";
  if (redeemCopy) {
    redeemCopy.disabled = true;
    delete redeemCopy.dataset.code;
  }
}

function isLocalPreview() {
  return ["localhost", "127.0.0.1", ""].includes(location.hostname) || location.protocol === "file:";
}

// Only used when the site runs without the serverless function (local preview).
function previewCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const pick = () =>
    Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  return `JEJE-${pick()}-${pick()}`;
}

async function issueRedeem(planName, paymentId) {
  if (!payRedeem || !redeemCode || !redeemNote || !paymentId) return;

  const request = ++redeemRequest;
  const isCredits = payState.kind === "credits";
  const label = isCredits ? `${payState.credits} credits` : `${planName} plan`;
  payRedeem.hidden = false;
  payRedeem.classList.remove("is-error");
  redeemCode.textContent = "Generating…";
  redeemNote.textContent = `Any device · ${label}`;
  if (redeemCopy) {
    redeemCopy.disabled = true;
    delete redeemCopy.dataset.code;
  }

  let code = "";
  let note = `Any device · ${label} · activate once`;

  try {
    const payload = isCredits
      ? { action: "issue", paymentId, kind: "credits", credits: payState.credits }
      : { action: "issue", paymentId, kind: "plan", plan: planName };
    const response = await fetch(REDEEM_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok || !data.code) {
      throw new Error(data?.error || "Could not create the code.");
    }
    code = data.code;
    if (data.kind === "credits") {
      payState.credits = Number(data.credits) || payState.credits;
      note = `Any device · ${payState.credits} credits · enter it in the app`;
    } else {
      payState.planDays = Number(data.planDays) || payState.planDays;
      note = `Any device · ${data.plan} plan · enter it in the app`;
    }
  } catch (error) {
    if (request !== redeemRequest) return;
    if (!isLocalPreview()) {
      payRedeem.classList.add("is-error");
      redeemCode.textContent = "Code unavailable";
      redeemNote.textContent = `${error.message || "Could not create the code."} Payment ID ${paymentId}.`;
      return;
    }
    code = previewCode();
    note = `Preview code · ${label} · API not running locally`;
  }

  if (request !== redeemRequest) return;
  redeemCode.textContent = code;
  redeemNote.textContent = note;
  if (redeemCopy) {
    redeemCopy.disabled = false;
    redeemCopy.dataset.code = code;
  }
}

redeemCopy?.addEventListener("click", async () => {
  const code = redeemCopy.dataset.code || "";
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    showToast("Redeem code copied");
  } catch {
    showToast("Select the code and copy it");
  }
});

if (downloadBtn) {
  if (downloadUrl) downloadBtn.href = downloadUrl;
  downloadBtn.addEventListener("click", (event) => {
    if (downloadUrl) return;
    event.preventDefault();
    showToast("Download link coming soon");
  });
}

const topupCredits = document.getElementById("topupCredits");
const topupPrice = document.getElementById("topupPrice");
const topupBuy = document.getElementById("topupBuy");
const topupNote = document.getElementById("topupNote");

function normaliseTopupCredits(value) {
  const rounded = Math.round(Number(value) / 100) * 100;
  if (!Number.isFinite(rounded)) return 100;
  return Math.min(50000, Math.max(100, rounded));
}

function syncTopup() {
  if (!topupCredits || !topupPrice) return 100;
  const credits = normaliseTopupCredits(topupCredits.value);
  const amount = credits / 100;
  topupPrice.textContent = `$${amount.toFixed(2)}`;
  if (topupNote) topupNote.textContent = `${credits.toLocaleString("en-US")} credits for $${amount.toFixed(2)}`;
  return credits;
}

topupCredits?.addEventListener("input", () => {
  syncTopup();
});
topupCredits?.addEventListener("change", () => {
  const credits = syncTopup();
  topupCredits.value = String(credits);
});
topupBuy?.addEventListener("click", () => {
  const credits = syncTopup();
  if (topupCredits) topupCredits.value = String(credits);
  openCheckout("Credit top-up", credits / 100, "", { kind: "credits", credits });
});
syncTopup();

document.querySelectorAll(".plan-cta[data-plan], .plan-cta[data-action='download']").forEach((cta) => {
  cta.addEventListener("click", () => {
    if (cta.dataset.action === "download") {
      goToDownload();
      return;
    }
    openCheckout(cta.dataset.plan, Number(cta.dataset.amount), cta.dataset.period || "");
  });
});

function clearPayTimers() {
  window.clearInterval(payState.poll);
  window.clearInterval(payState.tick);
  payState.poll = 0;
  payState.tick = 0;
}

async function callPayApi(payload) {
  const response = await fetch(PAY_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    // The error below covers an unreadable response.
  }

  if (!response.ok || !data?.ok) throw new Error(data?.error || "Payment service unavailable.");
  return data;
}

async function createKhqr(amount) {
  return callPayApi({ action: "create", amount });
}

async function openCheckout(name, amount, period, options = {}) {
  if (!payModal || !payCard || !name || !Number.isFinite(amount)) return;

  const request = ++payRequest;
  payState.name = name;
  payState.amount = amount;
  payState.period = period;
  payState.kind = options.kind === "credits" ? "credits" : "plan";
  payState.credits = payState.kind === "credits" ? Math.max(0, Math.round(Number(options.credits) || 0)) : 0;
  payState.trigger = document.activeElement;
  payState.id = null;
  clearPayTimers();
  resetRedeem();

  payTitle.textContent = name;
  payAmount.textContent = `$${amount.toFixed(2)}`;
  payPeriod.textContent = period;
  payCard.classList.remove("is-paid");
  payQrWrap.classList.remove("is-ready");
  payQr.removeAttribute("src");
  payStatus.textContent = "Creating your QR…";
  payStatus.classList.remove("is-error");
  payTimer.textContent = "";
  payCheckout.hidden = true;
  payRetry.hidden = true;
  payDownload.hidden = true;
  if (payReceipt) payReceipt.hidden = true;
  payState.planDays = payState.kind === "credits" ? 0 : period === "/week" ? 7 : 30;
  payState.paidAt = 0;
  payModal.classList.add("is-locked");
  payModal.classList.add("is-open");
  payModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("pay-open");
  payClose.focus({ preventScroll: true });

  try {
    const data = await createKhqr(amount);
    if (request !== payRequest) return;
    payState.id = data.id;
    payState.expires = Date.now() + (Number(data.ttl_ms) || 10 * 60 * 1000);
    payQr.src = data.qr_image;
    payQrWrap.classList.add("is-ready");
    payCheckout.href = data.checkout_url;
    payCheckout.hidden = false;
    payStatus.textContent = "Scan with ABA or Bakong";
    startCountdown();
    payState.poll = window.setInterval(checkPayment, KHQR_POLL_MS);
  } catch (error) {
    if (request !== payRequest) return;
    payQrWrap.classList.remove("is-ready");
    payStatus.textContent = error.message || "Could not create the QR. Try again.";
    payStatus.classList.add("is-error");
    payRetry.hidden = false;
  }
}

function startCountdown() {
  const paint = () => {
    const left = Math.max(0, payState.expires - Date.now());
    if (left <= 0) {
      markEnded("Expired");
      return;
    }
    const mins = Math.floor(left / 60000);
    const secs = Math.floor(left / 1000) % 60;
    payTimer.textContent = `Expires in ${mins}:${String(secs).padStart(2, "0")}`;
  };

  paint();
  payState.tick = window.setInterval(paint, 1000);
}

async function checkPayment() {
  const id = payState.id;
  if (!id || document.hidden) return;

  try {
    const data = await callPayApi({ action: "status", id });
    if (payState.id !== id || !data?.ok) return;

    const status = data.payment?.status;
    if (status === "Paid") markPaid();
    else if (status === "Expired" || status === "Failed") markEnded(status);
  } catch {
    // Keep the current QR; the next poll may recover.
  }
}

function markPaid() {
  if (payCard.classList.contains("is-paid")) return;
  clearPayTimers();
  payCard.classList.add("is-paid");
  payState.paidAt = Date.now();
  payQrWrap.classList.remove("is-ready");
  payStatus.textContent = "Payment received. Thank you!";
  payStatus.classList.remove("is-error");
  payTimer.textContent = "";
  payCheckout.hidden = true;
  payRetry.hidden = true;
  payDownload.hidden = false;
  if (payReceipt) payReceipt.hidden = false;
  showToast("Payment received");
  if (payState.id) issueRedeem(payState.name, payState.id);
}

function markEnded(status) {
  clearPayTimers();
  payQrWrap.classList.remove("is-ready");
  payStatus.textContent =
    status === "Expired"
      ? "QR expired. Generate a new one."
      : status === "Failed"
        ? "Payment did not go through."
        : "Payment status unavailable.";
  payStatus.classList.add("is-error");
  payTimer.textContent = "";
  payCheckout.hidden = true;
  payRetry.hidden = false;
  payDownload.hidden = true;
  if (payReceipt) payReceipt.hidden = true;
}

function closeCheckout() {
  if (!payModal) return;
  payRequest += 1;
  payModal.classList.remove("is-open");
  payModal.classList.remove("is-locked");
  payModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("pay-open");
  clearPayTimers();
  payState.id = null;

  const trigger = payState.trigger;
  payState.trigger = null;
  if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
}

// After payment the code must not vanish on a stray click: only the X closes.
function isPaidOpen() {
  return !!payCard?.classList.contains("is-paid");
}

/* ---------- Receipt (a small PDF built in the browser) ---------- */

function receiptDate(value) {
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function receiptNumber(value) {
  const date = new Date(value);
  const stamp = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("");
  const tail = (payState.id ? String(payState.id) : "").slice(-6) || "000000";
  return `JM-${stamp}-${tail}`;
}

// Hand-built PDF: six objects, Helvetica, ASCII only, so no library is needed.
function receiptPdf(info) {
  const ops = [];
  const escape = (value) =>
    String(value ?? "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/[\\()]/g, (match) => `\\${match}`)
      .replace(/[^\x20-\x7E]/g, "");

  const text = (font, size, x, y, color, value) =>
    ops.push(`BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${escape(value)}) Tj ET`);
  const rule = (y, color = "0.86 0.84 0.9") =>
    ops.push(`${color} RG 0.8 w 56 ${y} m 539 ${y} l S`);
  const heading = (y, title) => {
    text("F2", 11, 56, y, "0.45 0.18 0.78", title);
    rule(y - 9);
    return y - 32;
  };
  const row = (y, label, value, bold) => {
    text("F1", 9.5, 56, y, "0.5 0.5 0.57", label);
    text(bold ? "F2" : "F1", 10, 190, y, "0.12 0.12 0.17", value);
  };

  ops.push("0.66 0.33 0.97 rg 0 722 595 120 re f");
  text("F2", 22, 56, 790, "1 1 1", "JEJEMETHOD");
  text("F1", 10.5, 56, 770, "0.9 0.86 0.97", "Payment receipt");
  text("F1", 8.5, 56, 748, "0.86 0.82 0.95", "Digital purchase - KHQR");
  text("F2", 10, 505, 790, "1 1 1", "PAID");

  text("F1", 9, 56, 700, "0.5 0.5 0.57", "Receipt");
  text("F2", 10, 106, 700, "0.12 0.12 0.17", info.number);

  let y = heading(672, "Payment details");
  row(y, "Plan", info.plan);
  y -= 19;
  row(y, "Amount", info.amount);
  y -= 19;
  row(y, "Status", "Paid");
  y -= 19;
  row(y, "Date", info.date);
  y -= 19;
  row(y, "Method", "KHQR - Bakong");
  y -= 19;
  row(y, "Payment ID", info.paymentId);

  y = heading(y - 33, "Access");
  row(y, "Redeem code", info.code, true);
  y -= 19;
  row(y, info.kind === "credits" ? "Credits" : "Access length", info.kind === "credits" ? `${info.credits} credits` : `${info.planDays} days`);
  y -= 19;
  row(y, "Devices", "All devices / 1 account");

  text("F2", 9.5, 56, y - 26, "0.35 0.3 0.4", "How to activate");
  text("F1", 9.5, 56, y - 42, "0.4 0.4 0.46", "Open the JEJEMETHOD app, sign in, then choose Redeem code.");
  text("F1", 9.5, 56, y - 56, "0.4 0.4 0.46", "Paste the code. It works once, on any device.");

  ops.push("0.96 0.94 1 rg 56 300 483 58 re f");
  text("F1", 9.5, 72, 330, "0.45 0.4 0.52", "Total paid");
  text("F1", 8.5, 72, 316, "0.62 0.6 0.68", "One-time KHQR payment");
  text("F2", 17, 512, 320, "0.45 0.18 0.78", info.total);

  rule(150);
  text(
    "F1",
    8.5,
    56,
    132,
    "0.55 0.55 0.6",
    "Digital purchase. No physical goods are shipped. Keep this receipt for your records."
  );
  text("F1", 8.5, 56, 118, "0.55 0.55 0.6", "Merchant: JejeMethod - Payment provider: KHQR Pay");

  const content = ops.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;

  return new Blob([pdf], { type: "application/pdf" });
}

function receiptInfo() {
  const issued = (redeemCopy?.dataset.code || "").trim();
  const paidAt = payState.paidAt || Date.now();
  const isCredits = payState.kind === "credits";
  return {
    number: receiptNumber(paidAt),
    kind: payState.kind,
    plan: isCredits ? "Credit top-up" : `${payState.name || "Membership"} plan`,
    planDays: payState.planDays || 0,
    credits: payState.credits || 0,
    amount: `$${Number(payState.amount).toFixed(2)}${payState.period ? ` ${payState.period}` : ""}`,
    total: `$${Number(payState.amount).toFixed(2)}`,
    date: receiptDate(paidAt),
    paymentId: payState.id ? String(payState.id) : "-",
    code: issued || "Not issued yet",
  };
}

function downloadReceipt() {
  if (!payState.id) {
    showToast("Receipt is not ready yet");
    return;
  }

  const info = receiptInfo();
  const url = URL.createObjectURL(receiptPdf(info));
  const link = document.createElement("a");
  link.href = url;
  link.download = `JEJEMETHOD-receipt-${info.paymentId}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  showToast("Receipt downloaded");
}

payClose?.addEventListener("click", closeCheckout);
// The checkout only closes from the X: a stray backdrop tap or Escape must not
// throw away a QR the customer is about to scan, or the code they just paid for.
payModal?.querySelector("[data-pay-close]")?.addEventListener("click", () => {
  showToast(isPaidOpen() ? "Copy your code, then close with the X." : "Close with the X when you are done.");
});
payRetry?.addEventListener("click", () =>
  openCheckout(payState.name, payState.amount, payState.period, {
    kind: payState.kind,
    credits: payState.credits,
  })
);
payDownload?.addEventListener("click", goToDownload);
payReceipt?.addEventListener("click", downloadReceipt);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !payModal?.classList.contains("is-open")) return;
  showToast(isPaidOpen() ? "Copy your code, then close with the X." : "Close with the X when you are done.");
});
