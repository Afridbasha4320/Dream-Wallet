/**
 * Tells the other person about a family event: saves the note in their Notifications and pushes
 * it to their phone. The app never writes another person's inbox itself (Firestore rules: inbox
 * create = owner only); every event is checked here against the database first.
 *   { type: "invite", invitationId }  caller must be the inviter; tells the invitee (Accept / Decline).
 *   { type: "joined", familyId }      caller joined by link; tells the family owner.
 *   { type: "accepted", invitationId } caller accepted; tells the inviter.
 *   { type: "declined", invitationId } caller declined; tells the inviter (in-app only).
 *   { type: "history", familyId, memberId } owner shared earlier history; tells that member.
 *   { type: "delete-family", familyId } owner deletes the group: removes the group, its members,
 *        expenses, travel weeks, budgets, open invitations and link, then tells every other member.
 *   { type: "delete-account", confirm: "DELETE" }  Settings > Delete Account: deletes the caller's groups
 *        (as above), leaves the groups they joined, erases all their own data, then the sign-in.
 *   { type: "travel-expense", familyId, expenseId }  Travel Tracker: the caller added a travel
 *        expense; tells the payers.
 *   { type: "travel-paid", familyId, weekId }  a payer marked a week as paid; tells each claimant
 *        their own amount.
 * Every note is saved under a fixed id (create-once), so a retry or a repeated call never notifies twice.
 * Auth: Firebase ID token (Bearer). Sending uses the service account (FIREBASE_SERVICE_ACCOUNT).
 * Self-contained on purpose (no relative imports) so Vercel bundles it reliably.
 * Texts go out in the receiver's language (users/{uid}.language); the <i18n-data> block is
 * written by `node scripts/i18n.mjs` from src/locales.
 */

type Json = Record<string, any>;
type SA = { client_email: string; private_key: string; project_id: string };

const PROJECT_ID = "expensemanager-36736";
const APP_URL = (process.env.APP_URL || "https://dream-pocket.vercel.app").replace(/\/$/, "");
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const b64urlToBytes = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Firebase ID token -> uid (RS256, Google securetoken keys), or null. */
async function verifyIdToken(token: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0]!)));
    const p = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1]!)));
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== "RS256" || p.aud !== PROJECT_ID || p.iss !== `https://securetoken.google.com/${PROJECT_ID}`) return null;
    if (typeof p.exp !== "number" || p.exp < now || typeof p.sub !== "string" || !p.sub) return null;
    const keys = ((await (await fetch(JWKS_URL)).json()) as { keys: Json[] }).keys;
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk as JsonWebKey, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]!), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    return ok ? p.sub : null;
  } catch {
    return null;
  }
}

async function accessToken(sa: SA): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${b64url(sig)}` }),
  });
  const out = (await res.json()) as Json;
  if (!out.access_token) throw new Error("Google token exchange failed");
  return out.access_token;
}

function val(v: Json | undefined): any {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(val);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, val(x as Json)]));
  return undefined;
}

// <i18n-data> generated by scripts/i18n.mjs from src/locales/*.json; do not edit
const I18N: Record<string, Record<string, string>> = {"ar":{"🗑️ Group deleted":"🗑️ تم حذف المجموعة","{name} deleted the group {family}.":"حذف {name} المجموعة {family}.","Someone":"شخص ما","your group":"مجموعتك","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 دعوة عائلية","{name} invited you to join the {family} family. Tap to accept.":"دعاك {name} للانضمام إلى عائلة {family}. اضغط للقبول.","🎉 New family member":"🎉 فرد جديد في العائلة","{name} joined {family}.":"انضم {name} إلى {family}.","your family":"عائلتك","✅ Invitation accepted":"✅ تم قبول الدعوة","{name} accepted your invitation to join {family}.":"قبل {name} دعوتك للانضمام إلى {family}.","Invitation declined":"تم رفض الدعوة","{name} declined your invitation to join {family}.":"رفض {name} دعوتك للانضمام إلى {family}.","📜 Earlier history shared":"📜 تمت مشاركة السجل السابق","{name} shared the earlier expenses of {family} with you.":"شارك {name} معك المصروفات السابقة لـ {family}.","A member":"أحد الأعضاء","🧳 New travel expense":"🧳 مصروف سفر جديد","{name} added {amount} ({title}) for {date} in {group}.":"أضاف {name} مبلغ {amount} ({title}) بتاريخ {date} في {group}.","{name} added {amount} for {date} in {group}.":"أضاف {name} مبلغ {amount} بتاريخ {date} في {group}.","✅ Travel reimbursement paid":"✅ تم دفع تعويض السفر","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"حدّد {name} تعويض سفرك البالغ {amount} عن {range} كمدفوع.","the payer":"الدافع"},"bn":{"🗑️ Group deleted":"🗑️ গ্রুপ মুছে ফেলা হয়েছে","{name} deleted the group {family}.":"{name} {family} গ্রুপটি মুছে ফেলেছেন।","Someone":"কেউ একজন","your group":"আপনার গ্রুপ","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 পরিবারের আমন্ত্রণ","{name} invited you to join the {family} family. Tap to accept.":"{name} আপনাকে {family} পরিবারে যোগ দিতে আমন্ত্রণ জানিয়েছেন। গ্রহণ করতে ট্যাপ করুন।","🎉 New family member":"🎉 পরিবারের নতুন সদস্য","{name} joined {family}.":"{name} {family}-এ যোগ দিয়েছেন।","your family":"আপনার পরিবার","✅ Invitation accepted":"✅ আমন্ত্রণ গ্রহণ করা হয়েছে","{name} accepted your invitation to join {family}.":"{name} {family}-এ যোগ দেওয়ার আপনার আমন্ত্রণ গ্রহণ করেছেন।","Invitation declined":"আমন্ত্রণ প্রত্যাখ্যান করা হয়েছে","{name} declined your invitation to join {family}.":"{name} {family}-এ যোগ দেওয়ার আপনার আমন্ত্রণ প্রত্যাখ্যান করেছেন।","📜 Earlier history shared":"📜 আগের ইতিহাস শেয়ার করা হয়েছে","{name} shared the earlier expenses of {family} with you.":"{name} {family}-এর আগের খরচগুলো আপনার সাথে শেয়ার করেছেন।","A member":"একজন সদস্য","🧳 New travel expense":"🧳 নতুন ভ্রমণ খরচ","{name} added {amount} ({title}) for {date} in {group}.":"{name} {group}-এ {date}-এর জন্য {amount} ({title}) যোগ করেছেন।","{name} added {amount} for {date} in {group}.":"{name} {group}-এ {date}-এর জন্য {amount} যোগ করেছেন।","✅ Travel reimbursement paid":"✅ ভ্রমণ খরচের টাকা ফেরত দেওয়া হয়েছে","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range}-এর ভ্রমণ খরচ বাবদ আপনার {amount} ফেরত {name} পরিশোধিত হিসেবে চিহ্নিত করেছেন।","the payer":"প্রদানকারী"},"de":{"🗑️ Group deleted":"🗑️ Gruppe gelöscht","{name} deleted the group {family}.":"{name} hat die Gruppe {family} gelöscht.","Someone":"Jemand","your group":"deine Gruppe","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 Familieneinladung","{name} invited you to join the {family} family. Tap to accept.":"{name} hat dich in die Familie {family} eingeladen. Tippe zum Annehmen.","🎉 New family member":"🎉 Neues Familienmitglied","{name} joined {family}.":"{name} ist {family} beigetreten.","your family":"deine Familie","✅ Invitation accepted":"✅ Einladung angenommen","{name} accepted your invitation to join {family}.":"{name} hat deine Einladung zu {family} angenommen.","Invitation declined":"Einladung abgelehnt","{name} declined your invitation to join {family}.":"{name} hat deine Einladung zu {family} abgelehnt.","📜 Earlier history shared":"📜 Frühere Ausgaben geteilt","{name} shared the earlier expenses of {family} with you.":"{name} hat die früheren Ausgaben von {family} mit dir geteilt.","A member":"Ein Mitglied","🧳 New travel expense":"🧳 Neue Reiseausgabe","{name} added {amount} ({title}) for {date} in {group}.":"{name} hat {amount} ({title}) für {date} in {group} hinzugefügt.","{name} added {amount} for {date} in {group}.":"{name} hat {amount} für {date} in {group} hinzugefügt.","✅ Travel reimbursement paid":"✅ Reisekosten erstattet","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{name} hat deine Reisekostenerstattung von {amount} für {range} als bezahlt markiert.","the payer":"der Zahler"},"es":{"🗑️ Group deleted":"🗑️ Grupo eliminado","{name} deleted the group {family}.":"{name} eliminó el grupo {family}.","Someone":"Alguien","your group":"tu grupo","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 Invitación familiar","{name} invited you to join the {family} family. Tap to accept.":"{name} te invitó a unirte a la familia {family}. Toca para aceptar.","🎉 New family member":"🎉 Nuevo miembro en la familia","{name} joined {family}.":"{name} se unió a {family}.","your family":"tu familia","✅ Invitation accepted":"✅ Invitación aceptada","{name} accepted your invitation to join {family}.":"{name} aceptó tu invitación para unirse a {family}.","Invitation declined":"Invitación rechazada","{name} declined your invitation to join {family}.":"{name} rechazó tu invitación para unirse a {family}.","📜 Earlier history shared":"📜 Historial anterior compartido","{name} shared the earlier expenses of {family} with you.":"{name} compartió contigo los gastos anteriores de {family}.","A member":"Un miembro","🧳 New travel expense":"🧳 Nuevo gasto de viaje","{name} added {amount} ({title}) for {date} in {group}.":"{name} agregó {amount} ({title}) del {date} en {group}.","{name} added {amount} for {date} in {group}.":"{name} agregó {amount} del {date} en {group}.","✅ Travel reimbursement paid":"✅ Reembolso de viaje pagado","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{name} marcó como pagado tu reembolso de viaje de {amount} por {range}.","the payer":"el pagador"},"fr":{"🗑️ Group deleted":"🗑️ Groupe supprimé","{name} deleted the group {family}.":"{name} a supprimé le groupe {family}.","Someone":"Quelqu'un","your group":"votre groupe","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 Invitation familiale","{name} invited you to join the {family} family. Tap to accept.":"{name} vous invite à rejoindre la famille {family}. Touchez pour accepter.","🎉 New family member":"🎉 Nouveau membre de la famille","{name} joined {family}.":"{name} a rejoint {family}.","your family":"votre famille","✅ Invitation accepted":"✅ Invitation acceptée","{name} accepted your invitation to join {family}.":"{name} a accepté votre invitation à rejoindre {family}.","Invitation declined":"Invitation refusée","{name} declined your invitation to join {family}.":"{name} a refusé votre invitation à rejoindre {family}.","📜 Earlier history shared":"📜 Historique précédent partagé","{name} shared the earlier expenses of {family} with you.":"{name} a partagé avec vous les dépenses précédentes de {family}.","A member":"Un membre","🧳 New travel expense":"🧳 Nouvelle dépense de voyage","{name} added {amount} ({title}) for {date} in {group}.":"{name} a ajouté {amount} ({title}) pour le {date} dans {group}.","{name} added {amount} for {date} in {group}.":"{name} a ajouté {amount} pour le {date} dans {group}.","✅ Travel reimbursement paid":"✅ Remboursement de voyage payé","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{name} a marqué comme payé votre remboursement de voyage de {amount} pour {range}.","the payer":"le payeur"},"gu":{"🗑️ Group deleted":"🗑️ ગ્રુપ ડિલીટ થયું","{name} deleted the group {family}.":"{name} એ {family} ગ્રુપ ડિલીટ કર્યું.","Someone":"કોઈક","your group":"તમારું ગ્રુપ","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 પરિવાર આમંત્રણ","{name} invited you to join the {family} family. Tap to accept.":"{name} એ તમને {family} પરિવારમાં જોડાવા આમંત્રણ આપ્યું છે. સ્વીકારવા ટૅપ કરો.","🎉 New family member":"🎉 પરિવારમાં નવા સભ્ય","{name} joined {family}.":"{name} {family} માં જોડાયા.","your family":"તમારો પરિવાર","✅ Invitation accepted":"✅ આમંત્રણ સ્વીકાર્યું","{name} accepted your invitation to join {family}.":"{name} એ {family} માં જોડાવાનું તમારું આમંત્રણ સ્વીકાર્યું.","Invitation declined":"આમંત્રણ નકાર્યું","{name} declined your invitation to join {family}.":"{name} એ {family} માં જોડાવાનું તમારું આમંત્રણ નકાર્યું.","📜 Earlier history shared":"📜 અગાઉનો ઇતિહાસ શેર કર્યો","{name} shared the earlier expenses of {family} with you.":"{name} એ {family} ના અગાઉના ખર્ચ તમારી સાથે શેર કર્યા.","A member":"એક સભ્ય","🧳 New travel expense":"🧳 નવો મુસાફરી ખર્ચ","{name} added {amount} ({title}) for {date} in {group}.":"{name} એ {group} માં {date} માટે {amount} ({title}) ઉમેર્યા.","{name} added {amount} for {date} in {group}.":"{name} એ {group} માં {date} માટે {amount} ઉમેર્યા.","✅ Travel reimbursement paid":"✅ મુસાફરી ખર્ચની ભરપાઈ ચૂકવાઈ","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range} માટે તમારી {amount} ની મુસાફરી ખર્ચની ભરપાઈ {name} એ ચૂકવાયેલી તરીકે નોંધી છે.","the payer":"ચૂકવનાર"},"hi":{"🗑️ Group deleted":"🗑️ ग्रुप डिलीट हो गया","{name} deleted the group {family}.":"{name} ने {family} ग्रुप डिलीट कर दिया।","Someone":"कोई","your group":"आपके ग्रुप","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 परिवार का न्योता","{name} invited you to join the {family} family. Tap to accept.":"{name} ने आपको {family} परिवार से जुड़ने का न्योता दिया है। स्वीकार करने के लिए टैप करें।","🎉 New family member":"🎉 परिवार में नया सदस्य","{name} joined {family}.":"{name} {family} से जुड़ गए।","your family":"आपके परिवार","✅ Invitation accepted":"✅ न्योता स्वीकार हुआ","{name} accepted your invitation to join {family}.":"{name} ने {family} से जुड़ने का आपका न्योता स्वीकार कर लिया।","Invitation declined":"न्योता ठुकरा दिया","{name} declined your invitation to join {family}.":"{name} ने {family} से जुड़ने का आपका न्योता अस्वीकार कर दिया।","📜 Earlier history shared":"📜 पहले का हिसाब शेयर किया गया","{name} shared the earlier expenses of {family} with you.":"{name} ने {family} के पहले के खर्च आपके साथ शेयर किए।","A member":"एक सदस्य","🧳 New travel expense":"🧳 नया ट्रैवल खर्च","{name} added {amount} ({title}) for {date} in {group}.":"{name} ने {group} में {date} के लिए {amount} ({title}) जोड़े।","{name} added {amount} for {date} in {group}.":"{name} ने {group} में {date} के लिए {amount} जोड़े।","✅ Travel reimbursement paid":"✅ ट्रैवल खर्च का भुगतान हो गया","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range} के लिए आपके {amount} के ट्रैवल खर्च को {name} ने चुकाया हुआ मार्क कर दिया है।","the payer":"पेमेंट करने वाला"},"id":{"🗑️ Group deleted":"🗑️ Grup dihapus","{name} deleted the group {family}.":"{name} menghapus grup {family}.","Someone":"Seseorang","your group":"grup Anda","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 Undangan keluarga","{name} invited you to join the {family} family. Tap to accept.":"{name} mengundang Anda bergabung ke keluarga {family}. Ketuk untuk menerima.","🎉 New family member":"🎉 Anggota keluarga baru","{name} joined {family}.":"{name} bergabung ke {family}.","your family":"keluarga Anda","✅ Invitation accepted":"✅ Undangan diterima","{name} accepted your invitation to join {family}.":"{name} menerima undangan Anda untuk bergabung ke {family}.","Invitation declined":"Undangan ditolak","{name} declined your invitation to join {family}.":"{name} menolak undangan Anda untuk bergabung ke {family}.","📜 Earlier history shared":"📜 Riwayat sebelumnya dibagikan","{name} shared the earlier expenses of {family} with you.":"{name} membagikan pengeluaran sebelumnya dari {family} kepada Anda.","A member":"Seorang anggota","🧳 New travel expense":"🧳 Pengeluaran perjalanan baru","{name} added {amount} ({title}) for {date} in {group}.":"{name} menambahkan {amount} ({title}) untuk {date} di {group}.","{name} added {amount} for {date} in {group}.":"{name} menambahkan {amount} untuk {date} di {group}.","✅ Travel reimbursement paid":"✅ Penggantian perjalanan dibayar","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"Penggantian perjalanan Anda sebesar {amount} untuk {range} sudah ditandai dibayar oleh {name}.","the payer":"pembayar"},"ja":{"🗑️ Group deleted":"🗑️ グループが削除されました","{name} deleted the group {family}.":"{name}さんがグループ「{family}」を削除しました。","Someone":"誰か","your group":"あなたのグループ","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 家族への招待","{name} invited you to join the {family} family. Tap to accept.":"{name}さんから{family}家族への招待が届いています。タップして承認してください。","🎉 New family member":"🎉 新しい家族メンバー","{name} joined {family}.":"{name}さんが{family}に参加しました。","your family":"あなたの家族","✅ Invitation accepted":"✅ 招待が承認されました","{name} accepted your invitation to join {family}.":"{name}さんが{family}への招待を承認しました。","Invitation declined":"招待を辞退しました","{name} declined your invitation to join {family}.":"{name}さんが{family}への招待を辞退しました。","📜 Earlier history shared":"📜 以前の履歴が共有されました","{name} shared the earlier expenses of {family} with you.":"{name}さんが{family}の以前の支出をあなたと共有しました。","A member":"メンバー","🧳 New travel expense":"🧳 新しい旅行の支出","{name} added {amount} ({title}) for {date} in {group}.":"{name}さんが{group}に{date}の{amount}（{title}）を追加しました。","{name} added {amount} for {date} in {group}.":"{name}さんが{group}に{date}の{amount}を追加しました。","✅ Travel reimbursement paid":"✅ 旅行費の精算が完了しました","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range}の旅行費{amount}の精算が、{name}さんによって支払済みにされました。","the payer":"支払者"},"kn":{"🗑️ Group deleted":"🗑️ ಗುಂಪು ಅಳಿಸಲಾಗಿದೆ","{name} deleted the group {family}.":"{name} ಅವರು {family} ಗುಂಪನ್ನು ಅಳಿಸಿದ್ದಾರೆ.","Someone":"ಯಾರೋ ಒಬ್ಬರು","your group":"ನಿಮ್ಮ ಗುಂಪು","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 ಫ್ಯಾಮಿಲಿ ಆಹ್ವಾನ","{name} invited you to join the {family} family. Tap to accept.":"{name} ನಿಮ್ಮನ್ನು {family} ಫ್ಯಾಮಿಲಿಗೆ ಸೇರಲು ಆಹ್ವಾನಿಸಿದ್ದಾರೆ. ಒಪ್ಪಿಕೊಳ್ಳಲು ಟ್ಯಾಪ್ ಮಾಡಿ.","🎉 New family member":"🎉 ಹೊಸ ಫ್ಯಾಮಿಲಿ ಸದಸ್ಯ","{name} joined {family}.":"{name} {family} ಗೆ ಸೇರಿದರು.","your family":"ನಿಮ್ಮ ಫ್ಯಾಮಿಲಿ","✅ Invitation accepted":"✅ ಆಹ್ವಾನ ಒಪ್ಪಿಕೊಳ್ಳಲಾಗಿದೆ","{name} accepted your invitation to join {family}.":"{family} ಗೆ ಸೇರುವ ನಿಮ್ಮ ಆಹ್ವಾನವನ್ನು {name} ಒಪ್ಪಿಕೊಂಡಿದ್ದಾರೆ.","Invitation declined":"ಆಹ್ವಾನ ನಿರಾಕರಿಸಲಾಗಿದೆ","{name} declined your invitation to join {family}.":"{family} ಗೆ ಸೇರುವ ನಿಮ್ಮ ಆಹ್ವಾನವನ್ನು {name} ತಿರಸ್ಕರಿಸಿದ್ದಾರೆ.","📜 Earlier history shared":"📜 ಹಿಂದಿನ ಇತಿಹಾಸ ಹಂಚಿಕೊಳ್ಳಲಾಗಿದೆ","{name} shared the earlier expenses of {family} with you.":"{name} ಅವರು {family} ನ ಹಿಂದಿನ ಖರ್ಚುಗಳನ್ನು ನಿಮ್ಮೊಂದಿಗೆ ಹಂಚಿಕೊಂಡಿದ್ದಾರೆ.","A member":"ಒಬ್ಬ ಸದಸ್ಯ","🧳 New travel expense":"🧳 ಹೊಸ ಪ್ರಯಾಣದ ಖರ್ಚು","{name} added {amount} ({title}) for {date} in {group}.":"{name} ಅವರು {group} ನಲ್ಲಿ {date} ಗೆ {amount} ({title}) ಸೇರಿಸಿದ್ದಾರೆ.","{name} added {amount} for {date} in {group}.":"{name} ಅವರು {group} ನಲ್ಲಿ {date} ಗೆ {amount} ಸೇರಿಸಿದ್ದಾರೆ.","✅ Travel reimbursement paid":"✅ ಪ್ರಯಾಣದ ಖರ್ಚು ಮರುಪಾವತಿಯಾಗಿದೆ","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range} ಅವಧಿಯ ನಿಮ್ಮ {amount} ಪ್ರಯಾಣದ ಖರ್ಚಿನ ಮರುಪಾವತಿಯನ್ನು {name} ಅವರು ಪಾವತಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿದ್ದಾರೆ.","the payer":"ಪಾವತಿಸುವವರು"},"ml":{"🗑️ Group deleted":"🗑️ ഗ്രൂപ്പ് ഇല്ലാതാക്കി","{name} deleted the group {family}.":"{name} {family} ഗ്രൂപ്പ് ഇല്ലാതാക്കി.","Someone":"ഒരാൾ","your group":"നിങ്ങളുടെ ഗ്രൂപ്പ്","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 കുടുംബ ക്ഷണം","{name} invited you to join the {family} family. Tap to accept.":"{family} കുടുംബത്തിൽ ചേരാൻ {name} നിങ്ങളെ ക്ഷണിച്ചു. സ്വീകരിക്കാൻ ടാപ്പ് ചെയ്യുക.","🎉 New family member":"🎉 പുതിയ കുടുംബാംഗം","{name} joined {family}.":"{name} {family}-ൽ ചേർന്നു.","your family":"നിങ്ങളുടെ കുടുംബം","✅ Invitation accepted":"✅ ക്ഷണം സ്വീകരിച്ചു","{name} accepted your invitation to join {family}.":"{family}-ൽ ചേരാനുള്ള നിങ്ങളുടെ ക്ഷണം {name} സ്വീകരിച്ചു.","Invitation declined":"ക്ഷണം നിരസിച്ചു","{name} declined your invitation to join {family}.":"{family}-ൽ ചേരാനുള്ള നിങ്ങളുടെ ക്ഷണം {name} നിരസിച്ചു.","📜 Earlier history shared":"📜 മുമ്പത്തെ ചരിത്രം പങ്കിട്ടു","{name} shared the earlier expenses of {family} with you.":"{family}-ന്റെ മുമ്പത്തെ ചെലവുകൾ {name} നിങ്ങളുമായി പങ്കിട്ടു.","A member":"ഒരു അംഗം","🧳 New travel expense":"🧳 പുതിയ യാത്രാ ചെലവ്","{name} added {amount} ({title}) for {date} in {group}.":"{group}-ൽ {date}-ലേക്ക് {name} {amount} ({title}) ചേർത്തു.","{name} added {amount} for {date} in {group}.":"{group}-ൽ {date}-ലേക്ക് {name} {amount} ചേർത്തു.","✅ Travel reimbursement paid":"✅ യാത്രാ ചെലവ് തുക നൽകി","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range} കാലയളവിലെ നിങ്ങളുടെ {amount} യാത്രാ ചെലവ് തുക നൽകിയതായി {name} അടയാളപ്പെടുത്തി.","the payer":"പണം നൽകുന്നയാൾ"},"mr":{"🗑️ Group deleted":"🗑️ ग्रुप डिलीट झाला","{name} deleted the group {family}.":"{name} यांनी {family} ग्रुप डिलीट केला.","Someone":"कोणीतरी","your group":"तुमचा ग्रुप","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 कुटुंबाचे निमंत्रण","{name} invited you to join the {family} family. Tap to accept.":"{name} यांनी तुम्हाला {family} कुटुंबात सामील होण्याचे निमंत्रण दिले आहे. स्वीकारण्यासाठी टॅप करा.","🎉 New family member":"🎉 कुटुंबात नवीन सदस्य","{name} joined {family}.":"{family}: {name} सामील झाले.","your family":"तुमचे कुटुंब","✅ Invitation accepted":"✅ निमंत्रण स्वीकारले","{name} accepted your invitation to join {family}.":"{family} मध्ये सामील होण्याचे तुमचे निमंत्रण {name} यांनी स्वीकारले.","Invitation declined":"निमंत्रण नाकारले","{name} declined your invitation to join {family}.":"{family} मध्ये सामील होण्याचे तुमचे निमंत्रण {name} यांनी नाकारले.","📜 Earlier history shared":"📜 आधीचा इतिहास शेअर केला","{name} shared the earlier expenses of {family} with you.":"{name} यांनी {family} चे आधीचे खर्च तुमच्यासोबत शेअर केले.","A member":"एक सदस्य","🧳 New travel expense":"🧳 नवीन ट्रॅव्हल खर्च","{name} added {amount} ({title}) for {date} in {group}.":"{group}: {name} यांनी {date} साठी {amount} ({title}) जोडले.","{name} added {amount} for {date} in {group}.":"{group}: {name} यांनी {date} साठी {amount} जोडले.","✅ Travel reimbursement paid":"✅ ट्रॅव्हल खर्चाची परतफेड झाली","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range} साठी तुमच्या {amount} च्या ट्रॅव्हल खर्चाची परतफेड {name} यांनी भरली म्हणून नोंदवली आहे.","the payer":"पेमेंट करणारा"},"pa":{"🗑️ Group deleted":"🗑️ ਗਰੁੱਪ ਮਿਟਾ ਦਿੱਤਾ ਗਿਆ","{name} deleted the group {family}.":"{name} ਨੇ {family} ਗਰੁੱਪ ਮਿਟਾ ਦਿੱਤਾ।","Someone":"ਇੱਕ ਵਿਅਕਤੀ","your group":"ਤੁਹਾਡੇ ਗਰੁੱਪ","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 ਪਰਿਵਾਰਕ ਸੱਦਾ","{name} invited you to join the {family} family. Tap to accept.":"{name} ਨੇ ਤੁਹਾਨੂੰ {family} ਪਰਿਵਾਰ ਵਿੱਚ ਸ਼ਾਮਲ ਹੋਣ ਦਾ ਸੱਦਾ ਦਿੱਤਾ। ਸਵੀਕਾਰ ਕਰਨ ਲਈ ਟੈਪ ਕਰੋ।","🎉 New family member":"🎉 ਨਵਾਂ ਪਰਿਵਾਰਕ ਮੈਂਬਰ","{name} joined {family}.":"{name} {family} ਵਿੱਚ ਸ਼ਾਮਲ ਹੋਏ।","your family":"ਤੁਹਾਡੇ ਪਰਿਵਾਰ","✅ Invitation accepted":"✅ ਸੱਦਾ ਸਵੀਕਾਰ ਹੋ ਗਿਆ","{name} accepted your invitation to join {family}.":"{name} ਨੇ {family} ਵਿੱਚ ਸ਼ਾਮਲ ਹੋਣ ਦਾ ਤੁਹਾਡਾ ਸੱਦਾ ਸਵੀਕਾਰ ਕਰ ਲਿਆ।","Invitation declined":"ਸੱਦਾ ਨਾਮਨਜ਼ੂਰ ਕੀਤਾ","{name} declined your invitation to join {family}.":"{name} ਨੇ {family} ਵਿੱਚ ਸ਼ਾਮਲ ਹੋਣ ਦਾ ਤੁਹਾਡਾ ਸੱਦਾ ਅਸਵੀਕਾਰ ਕਰ ਦਿੱਤਾ।","📜 Earlier history shared":"📜 ਪਹਿਲਾਂ ਦਾ ਇਤਿਹਾਸ ਸਾਂਝਾ ਕੀਤਾ ਗਿਆ","{name} shared the earlier expenses of {family} with you.":"{name} ਨੇ {family} ਦੇ ਪਹਿਲਾਂ ਦੇ ਖਰਚੇ ਤੁਹਾਡੇ ਨਾਲ ਸਾਂਝੇ ਕੀਤੇ।","A member":"ਇੱਕ ਮੈਂਬਰ","🧳 New travel expense":"🧳 ਨਵਾਂ ਯਾਤਰਾ ਖਰਚਾ","{name} added {amount} ({title}) for {date} in {group}.":"{name} ਨੇ {group} ਵਿੱਚ {date} ਲਈ {amount} ({title}) ਜੋੜਿਆ।","{name} added {amount} for {date} in {group}.":"{name} ਨੇ {group} ਵਿੱਚ {date} ਲਈ {amount} ਜੋੜਿਆ।","✅ Travel reimbursement paid":"✅ ਯਾਤਰਾ ਖਰਚੇ ਦਾ ਭੁਗਤਾਨ ਹੋ ਗਿਆ","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range} ਲਈ ਤੁਹਾਡੇ {amount} ਦੇ ਯਾਤਰਾ ਖਰਚੇ ਨੂੰ {name} ਨੇ ਭੁਗਤਾਨ ਹੋਇਆ ਮਾਰਕ ਕਰ ਦਿੱਤਾ ਹੈ।","the payer":"ਭੁਗਤਾਨ ਕਰਨ ਵਾਲਾ"},"pt":{"🗑️ Group deleted":"🗑️ Grupo excluído","{name} deleted the group {family}.":"{name} excluiu o grupo {family}.","Someone":"Alguém","your group":"seu grupo","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 Convite de família","{name} invited you to join the {family} family. Tap to accept.":"{name} convidou você para entrar na família {family}. Toque para aceitar.","🎉 New family member":"🎉 Novo membro na família","{name} joined {family}.":"{name} entrou em {family}.","your family":"sua família","✅ Invitation accepted":"✅ Convite aceito","{name} accepted your invitation to join {family}.":"{name} aceitou seu convite para entrar em {family}.","Invitation declined":"Convite recusado","{name} declined your invitation to join {family}.":"{name} recusou seu convite para entrar em {family}.","📜 Earlier history shared":"📜 Histórico anterior compartilhado","{name} shared the earlier expenses of {family} with you.":"{name} compartilhou com você as despesas anteriores de {family}.","A member":"Um membro","🧳 New travel expense":"🧳 Nova despesa de viagem","{name} added {amount} ({title}) for {date} in {group}.":"{name} adicionou {amount} ({title}) do dia {date} em {group}.","{name} added {amount} for {date} in {group}.":"{name} adicionou {amount} do dia {date} em {group}.","✅ Travel reimbursement paid":"✅ Reembolso de viagem pago","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{name} marcou como pago o seu reembolso de viagem de {amount} referente a {range}.","the payer":"quem paga"},"ru":{"🗑️ Group deleted":"🗑️ Группа удалена","{name} deleted the group {family}.":"{name} удалил(а) группу {family}.","Someone":"Кто-то","your group":"вашей группе","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 Приглашение в семью","{name} invited you to join the {family} family. Tap to accept.":"{name} приглашает вас в семью «{family}». Нажмите, чтобы принять.","🎉 New family member":"🎉 Новый член семьи","{name} joined {family}.":"{name} теперь в {family}.","your family":"вашей семье","✅ Invitation accepted":"✅ Приглашение принято","{name} accepted your invitation to join {family}.":"{name} принял(а) ваше приглашение в {family}.","Invitation declined":"Приглашение отклонено","{name} declined your invitation to join {family}.":"{name} отклонил(а) ваше приглашение в {family}.","📜 Earlier history shared":"📜 Прошлая история открыта","{name} shared the earlier expenses of {family} with you.":"{name} открыл(а) вам прошлые расходы {family}.","A member":"Участник","🧳 New travel expense":"🧳 Новый расход на поездку","{name} added {amount} ({title}) for {date} in {group}.":"{name} добавил(а) {amount} ({title}) за {date} в {group}.","{name} added {amount} for {date} in {group}.":"{name} добавил(а) {amount} за {date} в {group}.","✅ Travel reimbursement paid":"✅ Расходы на поездки возмещены","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{name} отметил(а) как оплаченное возмещение за поездки {amount} за период {range}.","the payer":"плательщик"},"ta":{"🗑️ Group deleted":"🗑️ குழு நீக்கப்பட்டது","{name} deleted the group {family}.":"{name} {family} குழுவை நீக்கினார்.","Someone":"ஒருவர்","your group":"உங்கள் குழு","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 குடும்ப அழைப்பு","{name} invited you to join the {family} family. Tap to accept.":"{family} குடும்பத்தில் சேர {name} உங்களை அழைத்துள்ளார். ஏற்க தட்டவும்.","🎉 New family member":"🎉 புதிய குடும்ப உறுப்பினர்","{name} joined {family}.":"{name} {family}-ல் சேர்ந்தார்.","your family":"உங்கள் குடும்பம்","✅ Invitation accepted":"✅ அழைப்பு ஏற்கப்பட்டது","{name} accepted your invitation to join {family}.":"{family}-ல் சேர நீங்கள் அனுப்பிய அழைப்பை {name} ஏற்றுக்கொண்டார்.","Invitation declined":"அழைப்பு நிராகரிக்கப்பட்டது","{name} declined your invitation to join {family}.":"{family}-ல் சேர நீங்கள் அனுப்பிய அழைப்பை {name} நிராகரித்தார்.","📜 Earlier history shared":"📜 முந்தைய வரலாறு பகிரப்பட்டது","{name} shared the earlier expenses of {family} with you.":"{family}-ன் முந்தைய செலவுகளை {name} உங்களுடன் பகிர்ந்துள்ளார்.","A member":"ஒரு உறுப்பினர்","🧳 New travel expense":"🧳 புதிய பயணச் செலவு","{name} added {amount} ({title}) for {date} in {group}.":"{group}-ல் {date} தேதிக்கு {name} {amount} ({title}) சேர்த்தார்.","{name} added {amount} for {date} in {group}.":"{group}-ல் {date} தேதிக்கு {name} {amount} சேர்த்தார்.","✅ Travel reimbursement paid":"✅ பயணச் செலவுத் தொகை செலுத்தப்பட்டது","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range} காலத்துக்கான உங்கள் {amount} பயணச் செலவுத் தொகையை {name} செலுத்தப்பட்டதாகக் குறித்துள்ளார்.","the payer":"செலுத்துபவர்"},"te":{"🗑️ Group deleted":"🗑️ గ్రూప్ డిలీట్ అయింది","{name} deleted the group {family}.":"{name} {family} గ్రూప్‌ని డిలీట్ చేశారు.","Someone":"ఎవరో","your group":"మీ గ్రూప్","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 ఫ్యామిలీ ఆహ్వానం","{name} invited you to join the {family} family. Tap to accept.":"{name} మిమ్మల్ని {family} ఫ్యామిలీలో చేరమని ఆహ్వానించారు. అంగీకరించడానికి నొక్కండి.","🎉 New family member":"🎉 కొత్త ఫ్యామిలీ మెంబర్","{name} joined {family}.":"{name} {family} లో చేరారు.","your family":"మీ ఫ్యామిలీ","✅ Invitation accepted":"✅ ఆహ్వానం అంగీకరించారు","{name} accepted your invitation to join {family}.":"{family} లో చేరమని మీరు పంపిన ఆహ్వానాన్ని {name} అంగీకరించారు.","Invitation declined":"ఆహ్వానం తిరస్కరించారు","{name} declined your invitation to join {family}.":"{family} లో చేరమని మీరు పంపిన ఆహ్వానాన్ని {name} తిరస్కరించారు.","📜 Earlier history shared":"📜 పాత హిస్టరీ షేర్ చేశారు","{name} shared the earlier expenses of {family} with you.":"{family} పాత ఖర్చులను {name} మీతో షేర్ చేశారు.","A member":"ఒక మెంబర్","🧳 New travel expense":"🧳 కొత్త ప్రయాణ ఖర్చు","{name} added {amount} ({title}) for {date} in {group}.":"{name} {group} లో {date} కి {amount} ({title}) జోడించారు.","{name} added {amount} for {date} in {group}.":"{name} {group} లో {date} కి {amount} జోడించారు.","✅ Travel reimbursement paid":"✅ ప్రయాణ ఖర్చు డబ్బు చెల్లించారు","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range} కి మీ ప్రయాణ ఖర్చు {amount} ని {name} చెల్లించినట్టు మార్క్ చేశారు.","the payer":"చెల్లించేవారు"},"ur":{"🗑️ Group deleted":"🗑️ گروپ ڈیلیٹ ہو گیا","{name} deleted the group {family}.":"{name} نے {family} گروپ ڈیلیٹ کر دیا۔","Someone":"ایک شخص","your group":"آپ کے گروپ","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 فیملی کی دعوت","{name} invited you to join the {family} family. Tap to accept.":"{name} نے آپ کو {family} فیملی میں شامل ہونے کی دعوت دی۔ قبول کرنے کے لیے ٹیپ کریں۔","🎉 New family member":"🎉 فیملی کا نیا ممبر","{name} joined {family}.":"{name} {family} میں شامل ہو گئے۔","your family":"آپ کی فیملی","✅ Invitation accepted":"✅ دعوت قبول ہو گئی","{name} accepted your invitation to join {family}.":"{name} نے {family} میں شامل ہونے کی آپ کی دعوت قبول کر لی۔","Invitation declined":"دعوت مسترد کر دی","{name} declined your invitation to join {family}.":"{name} نے {family} میں شامل ہونے کی آپ کی دعوت مسترد کر دی۔","📜 Earlier history shared":"📜 پچھلی ہسٹری شیئر کی گئی","{name} shared the earlier expenses of {family} with you.":"{name} نے {family} کے پچھلے خرچ آپ کے ساتھ شیئر کیے۔","A member":"ایک ممبر","🧳 New travel expense":"🧳 سفر کا نیا خرچ","{name} added {amount} ({title}) for {date} in {group}.":"{name} نے {group} میں {date} کے لیے {amount} ({title}) شامل کیے۔","{name} added {amount} for {date} in {group}.":"{name} نے {group} میں {date} کے لیے {amount} شامل کیے۔","✅ Travel reimbursement paid":"✅ سفر کے خرچ کی ادائیگی ہو گئی","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"{range} کے لیے آپ کے {amount} کے سفر کے خرچ کو {name} نے ادا شدہ مارک کر دیا ہے۔","the payer":"ادا کرنے والا"},"zh":{"🗑️ Group deleted":"🗑️ 群组已删除","{name} deleted the group {family}.":"{name} 删除了群组{family}。","Someone":"有人","your group":"你的群组","👨‍👩‍👧 Family invitation":"👨‍👩‍👧 家庭邀请","{name} invited you to join the {family} family. Tap to accept.":"{name} 邀请你加入{family}家庭。点按即可接受。","🎉 New family member":"🎉 新的家庭成员","{name} joined {family}.":"{name} 已加入{family}。","your family":"你的家庭","✅ Invitation accepted":"✅ 邀请已接受","{name} accepted your invitation to join {family}.":"{name} 已接受你加入{family}的邀请。","Invitation declined":"已拒绝邀请","{name} declined your invitation to join {family}.":"{name} 已拒绝你加入{family}的邀请。","📜 Earlier history shared":"📜 已共享之前的记录","{name} shared the earlier expenses of {family} with you.":"{name} 已与你共享{family}之前的支出。","A member":"一位成员","🧳 New travel expense":"🧳 新的旅行支出","{name} added {amount} ({title}) for {date} in {group}.":"{name} 在{group}中添加了 {date} 的 {amount}（{title}）。","{name} added {amount} for {date} in {group}.":"{name} 在{group}中添加了 {date} 的 {amount}。","✅ Travel reimbursement paid":"✅ 旅行报销已支付","Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.":"你 {range} 的旅行报销 {amount} 已由 {name} 标记为已付。","the payer":"付款人"}};
// </i18n-data>
type T = (key: string, vars?: Record<string, string | number>) => string;
function translator(lang: unknown): T {
  const dict = (typeof lang === "string" && I18N[lang]) || {};
  return (key, vars) => {
    const s = dict[key] || key;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
  };
}
const localeOf = (lang: unknown) => `${typeof lang === "string" && lang ? lang : "en"}-IN-u-nu-latn`;
const dateIn = (iso: string, lang: unknown, opts: Intl.DateTimeFormatOptions) => {
  const d = new Date(`${iso}T00:00:00Z`);
  try {
    return d.toLocaleDateString(localeOf(lang), { ...opts, timeZone: "UTC" });
  } catch {
    return d.toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
  }
};

const DAY = 86_400_000;
const isoShift = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * DAY).toISOString().slice(0, 10);
/** Monday of the week (weeks run Monday to Sunday, same as src/lib/travel.ts). */
const mondayOf = (iso: string) => isoShift(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
const niceDate = (iso: string, lang?: unknown) => dateIn(iso, lang, { weekday: "short", day: "2-digit", month: "short" });
const weekRange = (monday: string, lang?: unknown) => {
  const f = (iso: string) => dateIn(iso, lang, { day: "numeric", month: "short" });
  return `${f(monday)} – ${f(isoShift(monday, 6))}`;
};

function toFs(v: any): Json {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}

/** Saves the in-app notification under a fixed id. False when it already exists (sent before). */
async function createInboxOnce(base: string, token: string, to: string, id: string, n: { title: string; body: string; route: string }, data: Json) {
  const doc = { id, title: n.title, body: n.body, type: "family", read: false, route: n.route, createdAt: new Date().toISOString(), data };
  const res = await fetch(`${base}/users/${encodeURIComponent(to)}/notifications?documentId=${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, toFs(v)])) }),
  });
  return res.ok; // 409 = already sent
}

/** Push to every device of one user, once per device (newest save wins). Returns pushes sent. */
async function pushTo(project: string, base: string, token: string, to: string, note: { title: string; body: string; route: string }) {
  const list = (await (await fetch(`${base}/users/${encodeURIComponent(to)}/fcmTokens?pageSize=50`, { headers: { authorization: `Bearer ${token}` } })).json()) as Json;
  let sent = 0;
  const docs = [...(list.documents ?? [])].sort((a: Json, b: Json) =>
    String(val(b.fields?.updatedAt) ?? "").localeCompare(String(val(a.fields?.updatedAt) ?? "")),
  );
  const seen = new Set<string>();
  for (const d of docs) {
    const fcm = val(d.fields?.token) || String(d.name).split("/").pop();
    const dev = val(d.fields?.deviceId);
    if (seen.has(fcm) || (dev && seen.has("dev:" + dev))) continue;
    seen.add(fcm);
    if (dev) seen.add("dev:" + dev);
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        message: {
          token: fcm,
          notification: { title: note.title, body: note.body },
          data: { url: note.route, category: "family", stored: "1" },
          webpush: {
            headers: { Urgency: "high", TTL: "86400" },
            notification: {
              icon: `${APP_URL}/pwa-192x192.png`,
              badge: `${APP_URL}/notif/badge.png`,
              image: `${APP_URL}/notif/family.jpg`,
              tag: "dp-family",
              renotify: true,
            },
            fcm_options: { link: APP_URL + note.route },
          },
        },
      }),
    });
    if (res.ok) sent++;
  }
  return sent;
}

export async function POST(request: Request): Promise<Response> {
  const uid = await verifyIdToken((request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  if (!uid) return json({ error: "unauthorized" }, 401);
  let body: Json;
  try {
    body = (await request.json()) as Json;
  } catch {
    return json({ error: "bad request" }, 400);
  }
  let sa: SA;
  try {
    sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? "");
  } catch {
    return json({ ok: false, skipped: "no service account" });
  }
  const token = await accessToken(sa);
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;
  const get = async (path: string): Promise<Json | null> => {
    const r = await fetch(`${base}/${path}`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const d = (await r.json()) as Json;
    return Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, val(v as Json)]));
  };

  type Note = { title: string; body: string; route: string };
  /** The receiver's language. */
  const langOf = async (u: string) => (await get(`users/${encodeURIComponent(u)}`).catch(() => null))?.language;
  /** Each note is saved once under `id`, then pushed (unless push is false). */
  const targets: { to: string; note: Note; id: string; data: Json; push?: boolean }[] = [];
  const idPart = (v: unknown) => encodeURIComponent(String(v)).slice(0, 200);
  const secondsOf = (ts: unknown) => Math.floor((Date.parse(String(ts)) || 0) / 1000);
  const docPrefix = `projects/${sa.project_id}/databases/(default)/documents/`;
  const authed = { authorization: `Bearer ${token}` };
  /** Full names of every document in a collection path (all pages). */
  const listNames = async (path: string): Promise<string[]> => {
    const out: string[] = [];
    let pageToken = "";
    do {
      const r = await fetch(`${base}/${path}?pageSize=300&mask.fieldPaths=__name__${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`, { headers: authed });
      if (!r.ok) throw new Error(`list ${path} ${r.status}`);
      const d = (await r.json()) as Json;
      for (const x of d.documents ?? []) out.push(x.name);
      pageToken = d.nextPageToken ?? "";
    } while (pageToken);
    return out;
  };
  /** Documents of a top-level collection where `field op value` (EQUAL or ARRAY_CONTAINS). */
  const query = async (collectionId: string, field: string, value: string, op = "EQUAL"): Promise<Json[]> => {
    const r = await fetch(`${base}:runQuery`, {
      method: "POST",
      headers: { ...authed, "content-type": "application/json" },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], where: { fieldFilter: { field: { fieldPath: field }, op, value: { stringValue: value } } } } }),
    });
    if (!r.ok) throw new Error(`query ${collectionId} ${r.status}`);
    return ((await r.json()) as Json[]).filter((x) => x.document).map((x) => x.document as Json);
  };
  /** Writes in batches of 400 (Firestore takes at most 500 per commit). */
  const commit = async (writes: Json[]) => {
    for (let i = 0; i < writes.length; i += 400) {
      const r = await fetch(`${base}:commit`, {
        method: "POST",
        headers: { ...authed, "content-type": "application/json" },
        body: JSON.stringify({ writes: writes.slice(i, i + 400) }),
      });
      if (!r.ok) throw new Error(`commit ${r.status}`);
    }
  };
  /**
   * The owner deletes a group: its members, expenses, travel weeks, budgets, open invitations and
   * join link, then the group itself; every other member gets a note.
   */
  const wipeFamily = async (familyId: string, fam: Json, ownerName: string | undefined) => {
    const fid = encodeURIComponent(familyId);
    const names: string[] = [];
    for (const sub of ["members", "expenses", "travelWeeks"]) names.push(...(await listNames(`families/${fid}/${sub}`)));
    for (const d of await query("familyBudgets", "familyId", familyId)) names.push(d.name);
    for (const d of await query("familyInvitations", "familyId", familyId)) if (val(d.fields?.status) === "pending") names.push(d.name);
    if (typeof fam.inviteCode === "string" && fam.inviteCode) names.push(`${docPrefix}familyInviteLinks/${fam.inviteCode}`);
    names.push(`${docPrefix}families/${familyId}`); // last: the group itself
    await commit(names.map((name) => ({ delete: name })));
    for (const member of (Array.isArray(fam.memberIds) ? fam.memberIds : []) as string[]) {
      if (member === uid) continue;
      const t = translator(await langOf(member));
      targets.push({
        to: member,
        id: `deleted-${idPart(familyId)}-${idPart(member)}`,
        data: { category: "family", kind: "family-deleted", familyId },
        note: {
          title: t("🗑️ Group deleted"),
          body: t("{name} deleted the group {family}.", { name: ownerName || t("Someone"), family: fam.familyName || t("your group") }),
          route: "/family-budget",
        },
      });
    }
  };
  if (body.type === "invite" && typeof body.invitationId === "string") {
    const inv = await get(`familyInvitations/${encodeURIComponent(body.invitationId)}`);
    if (!inv || inv.invitedBy !== uid || inv.status !== "pending") return json({ error: "forbidden" }, 403);
    const inviter = await get(`users/${uid}`);
    const to = String(inv.invitedUserId);
    const t = translator(await langOf(to));
    targets.push({
      to,
      id: `invite-${idPart(body.invitationId)}`,
      // the Notifications page draws Accept / Decline (and the text, in the app language) from data
      data: {
        category: "family",
        kind: "family-invite",
        invitationId: body.invitationId,
        familyId: String(inv.familyId ?? ""),
        familyName: String(inv.familyName ?? ""),
        inviterName: String(inviter?.username || t("Someone")),
      },
      note: {
        title: t("👨‍👩‍👧 Family invitation"),
        body: t("{name} invited you to join the {family} family. Tap to accept.", { name: inviter?.username || t("Someone"), family: inv.familyName || "" }),
        route: "/family-budget?invites=1",
      },
    });
  } else if (body.type === "joined" && typeof body.familyId === "string") {
    const fid = encodeURIComponent(body.familyId);
    const fam = await get(`families/${fid}`);
    const row = await get(`families/${fid}/members/${encodeURIComponent(uid)}`);
    if (!fam || !Array.isArray(fam.memberIds) || !fam.memberIds.includes(uid) || fam.ownerId === uid || !row) {
      return json({ error: "forbidden" }, 403);
    }
    const me = await get(`users/${uid}`);
    const to = String(fam.ownerId);
    const t = translator(await langOf(to));
    targets.push({
      to,
      id: `joined-${idPart(body.familyId)}-${idPart(uid)}-${secondsOf(row.joinedAt)}`,
      data: { category: "family", kind: "family-joined", familyId: body.familyId },
      note: {
        title: t("🎉 New family member"),
        body: t("{name} joined {family}.", { name: me?.username || t("Someone"), family: fam.familyName || t("your family") }),
        route: `/family-budget/${body.familyId}`,
      },
    });
  } else if ((body.type === "accepted" || body.type === "declined") && typeof body.invitationId === "string") {
    const inv = await get(`familyInvitations/${encodeURIComponent(body.invitationId)}`);
    if (!inv || inv.invitedUserId !== uid || inv.status !== body.type || !inv.invitedBy) return json({ error: "forbidden" }, 403);
    const me = await get(`users/${uid}`);
    const to = String(inv.invitedBy);
    const t = translator(await langOf(to));
    const vars = { name: me?.username || t("Someone"), family: inv.familyName || t("your family") };
    targets.push(
      body.type === "accepted"
        ? {
            to,
            id: `inv-accepted-${idPart(body.invitationId)}`,
            data: { category: "family", kind: "family-joined", familyId: String(inv.familyId ?? "") },
            note: {
              title: t("✅ Invitation accepted"),
              body: t("{name} accepted your invitation to join {family}.", vars),
              route: `/family-budget/${inv.familyId}`,
            },
          }
        : {
            to,
            id: `inv-declined-${idPart(body.invitationId)}`,
            data: { category: "family", kind: "family-declined", familyId: String(inv.familyId ?? "") },
            push: false,
            note: {
              title: t("Invitation declined"),
              body: t("{name} declined your invitation to join {family}.", vars),
              route: "/family-budget",
            },
          },
    );
  } else if (body.type === "delete-family" && typeof body.familyId === "string") {
    const fam = await get(`families/${encodeURIComponent(body.familyId)}`);
    if (!fam || fam.ownerId !== uid) return json({ error: "forbidden" }, 403);
    const me = await get(`users/${uid}`);
    try {
      await wipeFamily(body.familyId, fam, me?.username);
    } catch {
      return json({ error: "delete failed" }, 500);
    }
  } else if (body.type === "delete-account" && body.confirm === "DELETE") {
    // Settings > Account > Delete Account: erases everything saved for the caller, then (at the
    // end, after the group notes) the sign-in account itself.
    const me = await get(`users/${uid}`);
    try {
      // 1. Groups. The ones you created are deleted for everyone (members get a note); from the
      //    others you are removed. Expenses you added there stay with that group's shared record.
      const famDocs = [
        ...(await query("families", "memberIds", uid, "ARRAY_CONTAINS")),
        ...(await query("families", "pendingMemberIds", uid, "ARRAY_CONTAINS")),
      ];
      const seen = new Set<string>();
      const leave: Json[] = [];
      const remove = (fieldPath: string) => ({ fieldPath, removeAllFromArray: { values: [{ stringValue: uid }] } });
      for (const d of famDocs) {
        if (seen.has(d.name)) continue;
        seen.add(d.name);
        const familyId = String(d.name).split("/").pop()!;
        const fam = Object.fromEntries(Object.entries((d.fields ?? {}) as Json).map(([k, v]) => [k, val(v as Json)]));
        if (fam.ownerId === uid) {
          await wipeFamily(familyId, fam, me?.username);
          continue;
        }
        const fieldTransforms = [remove("memberIds"), remove("pendingMemberIds")];
        if (Array.isArray(fam.travel?.payerIds) && fam.travel.payerIds.includes(uid)) fieldTransforms.push(remove("travel.payerIds"));
        leave.push({ transform: { document: d.name, fieldTransforms }, currentDocument: { exists: true } });
        leave.push({ delete: `${d.name}/members/${uid}` });
      }
      await commit(leave);
      // 2. Everything saved under your own account.
      const names: string[] = [];
      for (const c of ["expenses", "budgets", "monthlyIncome", "familyBudgets"]) for (const d of await query(c, "userId", uid)) names.push(d.name);
      for (const f of ["invitedUserId", "invitedBy"]) for (const d of await query("familyInvitations", f, uid)) names.push(d.name);
      for (const sub of ["fcmTokens", "aiChats", "notificationsBin", "notifications"]) names.push(...(await listNames(`users/${uid}/${sub}`)));
      names.push(`${docPrefix}users/${uid}`); // last: the profile itself
      await commit([...new Set(names)].map((name) => ({ delete: name })));
    } catch (e) {
      console.error("delete-account", e);
      return json({ error: "delete failed" }, 500);
    }
  } else if (body.type === "history" && typeof body.familyId === "string" && typeof body.memberId === "string") {
    const fid = encodeURIComponent(body.familyId);
    const fam = await get(`families/${fid}`);
    const row = await get(`families/${fid}/members/${encodeURIComponent(body.memberId)}`);
    if (!fam || fam.ownerId !== uid || body.memberId === uid || !row || row.historyFrom !== "all") return json({ error: "forbidden" }, 403);
    const me = await get(`users/${uid}`);
    const to = body.memberId;
    const t = translator(await langOf(to));
    targets.push({
      to,
      // once per member per minute (sharing, hiding and sharing again quickly sends one note)
      id: `history-${idPart(body.familyId)}-${idPart(to)}-${Math.floor(Date.now() / 60_000)}`,
      data: { category: "family", kind: "family-history", familyId: body.familyId },
      note: {
        title: t("📜 Earlier history shared"),
        body: t("{name} shared the earlier expenses of {family} with you.", { name: me?.username || t("Someone"), family: fam.familyName || t("your family") }),
        route: `/family-budget/${body.familyId}`,
      },
    });
  } else if (body.type === "travel-expense" && typeof body.familyId === "string" && typeof body.expenseId === "string") {
    const fid = encodeURIComponent(body.familyId);
    const fam = await get(`families/${fid}`);
    const exp = await get(`families/${fid}/expenses/${encodeURIComponent(body.expenseId)}`);
    if (!fam || !Array.isArray(fam.memberIds) || !fam.memberIds.includes(uid)) return json({ error: "forbidden" }, 403);
    if (!fam.travel?.enabled || !exp || exp.addedBy !== uid || exp.travel !== true) return json({ error: "forbidden" }, 403);
    const me = await get(`users/${uid}`);
    const amount = `₹${Number(exp.amount || 0).toLocaleString("en-IN")}`;
    const week = mondayOf(String(exp.date));
    for (const payer of (fam.travel.payerIds ?? []) as string[]) {
      if (payer === uid || !fam.memberIds.includes(payer)) continue;
      const lang = await langOf(payer);
      const t = translator(lang);
      const vars = { name: me?.username || t("A member"), amount, title: exp.title || "", date: niceDate(String(exp.date), lang), group: fam.familyName || t("your group") };
      targets.push({
        to: payer,
        id: `travel-exp-${body.expenseId}-${payer}`,
        data: { category: "family", kind: "travel", familyId: body.familyId, weekId: week },
        note: {
          title: t("🧳 New travel expense"),
          body: exp.title
            ? t("{name} added {amount} ({title}) for {date} in {group}.", vars)
            : t("{name} added {amount} for {date} in {group}.", vars),
          route: `/family-budget/${body.familyId}?week=${week}`,
        },
      });
    }
  } else if (body.type === "travel-paid" && typeof body.familyId === "string" && /^\d{4}-\d{2}-\d{2}$/.test(String(body.weekId))) {
    const fid = encodeURIComponent(body.familyId);
    const fam = await get(`families/${fid}`);
    const wk = await get(`families/${fid}/travelWeeks/${body.weekId}`);
    if (!fam?.travel?.enabled || !Array.isArray(fam.travel.payerIds) || !fam.travel.payerIds.includes(uid)) return json({ error: "forbidden" }, 403);
    const payments = (wk?.payments ?? []) as Json[];
    const n = payments.length - 1;
    const p = payments[n];
    if (!p || p.by !== uid) return json({ error: "forbidden" }, 403);
    const me = await get(`users/${uid}`);
    for (const [claimant, amt] of Object.entries((p.perMember ?? {}) as Record<string, number>)) {
      if (claimant === uid) continue;
      const lang = await langOf(claimant);
      const t = translator(lang);
      targets.push({
        to: claimant,
        id: `travel-paid-${body.familyId}-${body.weekId}-${n}-${claimant}`,
        data: { category: "family", kind: "travel", familyId: body.familyId, weekId: body.weekId },
        note: {
          title: t("✅ Travel reimbursement paid"),
          body: t("Your travel reimbursement of {amount} for {range} has been marked as paid by {name}.", {
            amount: `₹${Number(amt || 0).toLocaleString("en-IN")}`,
            range: weekRange(String(body.weekId), lang),
            name: me?.username || t("the payer"),
          }),
          route: `/family-budget/${body.familyId}?week=${body.weekId}`,
        },
      });
    }
  } else {
    return json({ error: "bad request" }, 400);
  }

  let saved = 0;
  let sent = 0;
  for (const t of targets) {
    if (!(await createInboxOnce(base, token, t.to, t.id, t.note, t.data))) continue;
    saved++;
    if (t.push !== false) sent += await pushTo(sa.project_id, base, token, t.to, t.note);
  }
  if (body.type === "delete-account") {
    // Last step: the sign-in account. If this fails the app deletes it itself (user.delete()).
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${sa.project_id}/accounts:delete`, {
      method: "POST",
      headers: { ...authed, "content-type": "application/json" },
      body: JSON.stringify({ localId: uid }),
    }).catch(() => null);
    return json({ ok: true, saved, sent, authDeleted: !!r?.ok });
  }
  return json({ ok: true, saved, sent });
}
