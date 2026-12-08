import { type Expense, categoryMeta, formatINR } from "./expense-utils";
import { dateLocale, t, tCategory } from "./i18n";

/**
 * Share receipt (founder 2026-12-08): every share makes a fresh official Dream Pocket receipt,
 * like the transaction receipts of PhonePe / Google Pay / Paytm: our logo, status, big amount,
 * payee, date and time, and a details card (category, type, payment method with the app's logo,
 * budget month, notes, reference). An attached bill photo goes along as a second image.
 */

/** The receipt first, then the attached bill photo (when it can be fetched). */
export async function getReceiptFilesToShare(expense: Expense, dateTimeStr: string): Promise<File[]> {
  const files = [await generateBrandedReceiptFile(expense, dateTimeStr)];
  if (expense.imageUrl) {
    try {
      const response = await fetch(expense.imageUrl, { mode: "cors" });
      if (response.ok) {
        const blob = await response.blob();
        const mime = blob.type || "image/jpeg";
        files.push(new File([blob], `DreamPocket_Bill_${expense.id}.${mime.includes("png") ? "png" : "jpg"}`, { type: mime }));
      }
    } catch (err) {
      console.warn("Bill photo not added to the share", err);
    }
  }
  return files;
}

/** Only the receipt image (kept for callers that share one file). */
export function getReceiptFileToShare(expense: Expense, dateTimeStr: string): Promise<File> {
  return generateBrandedReceiptFile(expense, dateTimeStr);
}

/* ------------------------------------------------------------------ drawing */

const W = 540; // logical width; drawn at 2x for a sharp image (1080 px wide)
const SCALE = 2;
const PAD = 20; // page margin
const CARD_X = PAD;
const CARD_W = W - PAD * 2;
const IN = 24; // card inner padding
const FONT = "Inter, 'Noto Sans', 'Noto Sans Telugu', 'Segoe UI', Roboto, system-ui, sans-serif";
const GREEN = "#0a8a5f";
const INK = "#111827";
const MUTED = "#6b7280";
const LINE = "#e5e7eb";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Payment method -> shown name + logo (same mapping as the expense page). */
function paymentInfo(method?: string, type?: string): { label: string; icon?: string; via?: string } {
  const m = (method || type || "UPI").toLowerCase();
  const upi = (label: string, file: string) => ({ label, icon: `/payment-icons/${file}.png`, via: "UPI" });
  if (/phone ?_?pe/.test(m)) return upi("PhonePe", "phonepe");
  if (m.includes("gpay") || m.includes("google")) return upi("Google Pay", "gpay");
  if (m.includes("paytm")) return upi("Paytm", "paytm");
  if (m.includes("cred")) return upi("CRED", "cred");
  if (m.includes("bhim")) return upi("BHIM", "bhim");
  if (m.includes("amazon")) return upi("Amazon Pay", "amazonpay");
  if (m.includes("fampay")) return upi("FamPay", "fampay");
  if (m.includes("mobikwik")) return upi("MobiKwik", "mobikwik");
  if (m.includes("cash")) return { label: t("Cash"), icon: "/payment-icons/cash.png" };
  if (m.includes("debit")) return { label: t("Debit Card") };
  if (m.includes("credit")) return { label: t("Credit Card") };
  if (m.includes("bank") || m.includes("transfer")) return { label: t("Bank Transfer") };
  if (m === "upi") return { label: "UPI", icon: "/payment-icons/upi.png" };
  return { label: method || "UPI", icon: "/payment-icons/upi.png", via: "UPI" };
}

/** A CSS colour the canvas can use (CSS variables resolved, fallback green). */
function canvasColor(c: string): string {
  const v = /^var\((--[^)]+)\)$/.exec(c.trim());
  const resolved = v ? getComputedStyle(document.documentElement).getPropertyValue(v[1]!).trim() : c;
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe || !resolved) return GREEN;
  probe.fillStyle = GREEN;
  probe.fillStyle = resolved;
  return String(probe.fillStyle);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Splits text into lines that fit `max` px (by words; a word wider than a line is broken by characters). */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, maxLines = 6): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const cand = line ? `${line} ${word}` : word;
      if (ctx.measureText(cand).width <= max) {
        line = cand;
        continue;
      }
      if (line) out.push(line);
      line = "";
      for (const ch of Array.from(word)) {
        if (line && ctx.measureText(line + ch).width > max) {
          out.push(line);
          line = "";
        }
        line += ch;
      }
    }
    out.push(line);
  }
  if (out.length <= maxLines) return out;
  const cut = out.slice(0, maxLines);
  let last = cut[maxLines - 1]!;
  while (last && ctx.measureText(`${last}…`).width > max) last = last.slice(0, -1);
  cut[maxLines - 1] = `${last}…`;
  return cut;
}

function dashed(ctx: CanvasRenderingContext2D, y: number) {
  ctx.save();
  ctx.strokeStyle = "#d1d5db";
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(CARD_X + IN, y);
  ctx.lineTo(CARD_X + CARD_W - IN, y);
  ctx.stroke();
  ctx.restore();
  // ticket notches
  ctx.save();
  ctx.fillStyle = "#eef3f1";
  for (const x of [CARD_X, CARD_X + CARD_W]) {
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

type Assets = { logo: HTMLImageElement | null; pay: HTMLImageElement | null };

/** Draws the whole receipt and returns its height. Called twice: to measure, then for real. */
function draw(ctx: CanvasRenderingContext2D, e: Expense, a: Assets, cardH: number): number {
  const isIncome = (e.category || "").toLowerCase() === "income" || e.amount < 0;
  const title = e.title.replace(/^(Paid to |Received from |Cashback from )/, "");
  const lc = dateLocale();
  const created = e.createdAt?.seconds ? new Date(e.createdAt.seconds * 1000) : null;
  const day = new Date(`${e.date}T00:00:00`);
  const dateLong = Number.isNaN(day.getTime()) ? e.date : day.toLocaleDateString(lc, { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  const time = created ? created.toLocaleTimeString(lc, { hour: "numeric", minute: "2-digit" }) : "";
  const pay = paymentInfo(e.paymentMethod, e.paymentType);
  const type = e.isBudgetExpense ? (isIncome ? t("Budget profit") : t("Budget expense")) : isIncome ? t("Income") : t("Expense");
  const ref = `DP${e.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 12).toUpperCase()}`;

  // page
  ctx.fillStyle = "#eef3f1";
  ctx.fillRect(0, 0, W, 4000);

  // header band
  const band = ctx.createLinearGradient(0, 0, W, 190);
  band.addColorStop(0, "#0c9a6a");
  band.addColorStop(1, "#066446");
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, W, 190);
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(W - 40, 20, 120, 0, Math.PI * 2);
  ctx.arc(W - 150, 190, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // logo + brand
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, PAD + 4, 30, 48, 48, 14);
  ctx.fill();
  if (a.logo) ctx.drawImage(a.logo, PAD + 10, 36, 36, 36);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `700 23px ${FONT}`;
  ctx.fillText("Dream Pocket", PAD + 66, 52);
  ctx.globalAlpha = 0.85;
  ctx.font = `500 14px ${FONT}`;
  ctx.fillText(t("Transaction receipt"), PAD + 66, 73);
  ctx.globalAlpha = 1;

  // card
  const cardY = 104;
  ctx.save();
  ctx.shadowColor = "rgba(6, 78, 59, 0.14)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, CARD_X, cardY, CARD_W, cardH, 24);
  ctx.fill();
  ctx.restore();

  // status
  let y = cardY + 34;
  const cx = W / 2;
  ctx.fillStyle = "#e6f6ef";
  ctx.beginPath();
  ctx.arc(cx, y + 22, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.arc(cx, y + 22, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 9, y + 23);
  ctx.lineTo(cx - 2, y + 30);
  ctx.lineTo(cx + 10, y + 15);
  ctx.stroke();
  y += 78;
  ctx.textAlign = "center";
  ctx.fillStyle = GREEN;
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText(isIncome ? t("Received") : t("Paid"), cx, y);

  // amount
  y += 54;
  ctx.fillStyle = INK;
  ctx.font = `800 50px ${FONT}`;
  ctx.fillText(formatINR(Math.abs(e.amount)), cx, y);

  // payee
  y += 36;
  ctx.font = `600 19px ${FONT}`;
  const payee = (isIncome ? t("Received from {name}", { name: title }) : t("Paid to {name}", { name: title })).trim();
  for (const l of wrap(ctx, payee, CARD_W - IN * 2, 2)) {
    ctx.fillText(l, cx, y);
    y += 26;
  }
  ctx.fillStyle = MUTED;
  ctx.font = `500 15px ${FONT}`;
  ctx.fillText([dateLong, time].filter(Boolean).join(" · "), cx, y + 2);
  y += 30;

  dashed(ctx, y);
  y += 30;

  // details
  const labelX = CARD_X + IN;
  const valueRight = CARD_X + CARD_W - IN;
  const row = (label: string, value: string, opts: { dot?: string; icon?: HTMLImageElement | null } = {}) => {
    ctx.textAlign = "left";
    ctx.fillStyle = MUTED;
    ctx.font = `500 15.5px ${FONT}`;
    ctx.fillText(label, labelX, y);
    ctx.textAlign = "right";
    ctx.fillStyle = INK;
    ctx.font = `600 16.5px ${FONT}`;
    const lines = wrap(ctx, value, CARD_W - IN * 2 - 150, 3);
    lines.forEach((l, i) => ctx.fillText(l, valueRight, y + i * 23));
    const firstW = ctx.measureText(lines[0] ?? "").width;
    if (opts.icon) {
      const s = 24;
      ctx.save();
      roundRect(ctx, valueRight - firstW - s - 8, y - 18, s, s, 6);
      ctx.clip();
      ctx.drawImage(opts.icon, valueRight - firstW - s - 8, y - 18, s, s);
      ctx.restore();
    } else if (opts.dot) {
      ctx.fillStyle = opts.dot;
      ctx.beginPath();
      ctx.arc(valueRight - firstW - 13, y - 6, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    y += 23 * (lines.length - 1) + 20;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(labelX, y);
    ctx.lineTo(valueRight, y);
    ctx.stroke();
    y += 32;
  };
  row(isIncome ? t("Received from") : t("Paid to"), title || "-");
  row(t("Amount"), formatINR(Math.abs(e.amount)));
  row(t("Category"), tCategory(e.category || "Other"), { dot: canvasColor(categoryMeta(e.category).color) });
  row(t("Type"), type);
  row(t("Payment Method"), pay.via ? `${pay.label} · ${pay.via}` : pay.label, { icon: a.pay });
  row(t("Date"), dateLong);
  if (time) row(t("Time"), time);
  if (e.budgetMonth) {
    const [yy, mm] = e.budgetMonth.split("-").map(Number);
    row(t("Budget month"), new Date(yy!, (mm ?? 1) - 1, 1).toLocaleDateString(lc, { month: "long", year: "numeric" }));
  }
  if (e.imageUrl) row(t("Bill photo"), t("Attached"));

  // notes block
  const notes = (e.description || "").trim();
  if (notes) {
    ctx.textAlign = "left";
    ctx.fillStyle = MUTED;
    ctx.font = `500 15.5px ${FONT}`;
    ctx.fillText(t("Notes"), labelX, y);
    y += 14;
    ctx.font = `500 16px ${FONT}`;
    const lines = wrap(ctx, notes, CARD_W - IN * 2 - 28, 8);
    const boxH = lines.length * 23 + 24;
    ctx.fillStyle = "#f3f6f5";
    roundRect(ctx, labelX, y, CARD_W - IN * 2, boxH, 14);
    ctx.fill();
    ctx.fillStyle = INK;
    lines.forEach((l, i) => ctx.fillText(l, labelX + 14, y + 29 + i * 23));
    y += boxH + 26;
  }

  dashed(ctx, y - 6);
  y += 28;
  ctx.textAlign = "left";
  ctx.fillStyle = MUTED;
  ctx.font = `500 14px ${FONT}`;
  ctx.fillText(t("Reference ID"), labelX, y);
  ctx.textAlign = "right";
  ctx.fillStyle = INK;
  ctx.font = `600 14.5px ui-monospace, 'SF Mono', Menlo, Consolas, monospace`;
  ctx.fillText(ref, valueRight, y);
  y += 26;
  const cardBottom = y;

  // footer
  y += 34;
  ctx.textAlign = "center";
  ctx.fillStyle = "#374151";
  ctx.font = `600 15px ${FONT}`;
  ctx.fillText(t("Recorded with Dream Pocket"), cx, y);
  y += 22;
  ctx.fillStyle = MUTED;
  ctx.font = `500 13px ${FONT}`;
  const now = new Date();
  ctx.fillText(
    t("Generated on {date}", { date: `${now.toLocaleDateString(lc, { day: "2-digit", month: "short", year: "numeric" })}, ${now.toLocaleTimeString(lc, { hour: "numeric", minute: "2-digit" })}` }),
    cx,
    y,
  );
  y += 20;
  ctx.fillText("dream-pocket.vercel.app", cx, y);
  y += 30;

  return cardH ? y : cardBottom - cardY; // measuring pass returns the card height
}

/** A fresh, high-resolution Dream Pocket receipt (PNG). */
export async function generateBrandedReceiptFile(expense: Expense, _dateTimeStr?: string): Promise<File> {
  const pay = paymentInfo(expense.paymentMethod, expense.paymentType);
  const [logo, payImg] = await Promise.all([loadImage("/logo.png"), pay.icon ? loadImage(pay.icon) : Promise.resolve(null)]);
  try {
    await document.fonts?.ready;
  } catch {
    /* fonts API missing */
  }
  const assets = { logo, pay: payImg };

  // 1) measure
  const probe = document.createElement("canvas");
  probe.width = W;
  probe.height = 10;
  const pctx = probe.getContext("2d");
  if (!pctx) throw new Error("Unable to create canvas context");
  const cardH = draw(pctx, expense, assets, 0);

  // 2) draw
  const measureFull = document.createElement("canvas").getContext("2d")!;
  const H = Math.ceil(draw(measureFull, expense, assets, cardH));
  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create canvas context");
  ctx.scale(SCALE, SCALE);
  draw(ctx, expense, assets, cardH);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not create the receipt image");
  const safe = (expense.title || "receipt").replace(/^(Paid to |Received from )/, "").replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 40);
  return new File([blob], `DreamPocket_Receipt_${safe || expense.id}.png`, { type: "image/png" });
}

/** Downloads a File to the user's device. */
export function downloadReceiptFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Share button: the system share sheet with the receipt (+ bill photo); when files cannot be
 * shared, the receipt is downloaded instead. Returns "shared" | "downloaded" | "cancelled".
 */
export async function shareReceipt(expense: Expense, dateTimeStr: string, title: string, text: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const files = await getReceiptFilesToShare(expense, dateTimeStr);
  const canFiles = (list: File[]) => typeof navigator.canShare === "function" && navigator.canShare({ files: list });
  const list = canFiles(files) ? files : canFiles(files.slice(0, 1)) ? files.slice(0, 1) : null;
  if (list && navigator.share) {
    try {
      await navigator.share({ title, text, files: list });
      return "shared";
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return "cancelled";
    }
  }
  downloadReceiptFile(files[0]!);
  return "downloaded";
}
