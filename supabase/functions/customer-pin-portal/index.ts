import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });
function normalizePhone(v: unknown) {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.startsWith("0091") && d.length === 14) d = d.slice(4);
  if (d.startsWith("91") && d.length === 12) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^\d{10}$/.test(d) ? d : "";
}
async function phoneHash(phone: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(phone));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}
function safeText(v: unknown, max = 160) { return String(v ?? "").trim().slice(0, max); }
function normalizeShopPart(v: unknown) { return safeText(v, 240).toLowerCase().replace(/\\s+/g, " ").trim(); }
async function stableShopId(record: any) {
  const explicit = safeText(record?.shopId || record?.shop_id, 120);
  if (explicit) return explicit;
  const identity = [normalizeShopPart(record?.shopName || "Dukaan"), normalizePhone(record?.shopPhone), normalizeShopPart(record?.shopAddress)].join("|");
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
  }
function cid(t: any) { return String(t?.customerId ?? t?.customer_id ?? ""); }
function safeLine(v: any) {
  const out: any = {};
  for (const key of ["name","itemName","title","qty","quantity","price","rate","unitPrice","total","amount"]) {
    if (v?.[key] !== undefined && v?.[key] !== null) out[key] =
      ["qty","quantity","price","rate","unitPrice","total","amount"].includes(key)
        ? Number(v[key]) || 0 : safeText(v[key], 120);
  }
  return out;
}
function safeTransaction(t: any) {
  const out: any = {};
  for (const key of ["id","type","date","created_at","total","amount","mode","invoiceNo","invoice_no","customerId","customer_id"]) {
    if (t?.[key] !== undefined && t?.[key] !== null) out[key] =
      ["total","amount"].includes(key) ? Number(t[key]) || 0 : safeText(t[key], 120);
  }
  if (Array.isArray(t?.lines)) out.lines = t.lines.slice(0, 100).map(safeLine);
  if (Array.isArray(t?.items)) out.items = t.items.slice(0, 100).map(safeLine);
  return out;
}
function indiaMonthKey() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  return parts.find(p => p.type === "year")!.value + "-" + parts.find(p => p.type === "month")!.value;
}
function safeReminder(r: any) {
  const out: any = {};
  for (const key of ["id","customerId","customer_id","title","body","message","date","created_at","status"]) {
    if (r?.[key] !== undefined && r?.[key] !== null) out[key] = safeText(r[key], 240);
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return json({ error: "Customer portal service is not configured." }, 503);
    const body = await req.json();
    const action = String(body?.action ?? "");
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

    if (action === "publish") {
      const token = String(req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ error: "Sign in with Google as the shop owner first." }, 401);
      const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data: userData, error: authError } = await authClient.auth.getUser(token);
      if (authError || !userData?.user) return json({ error: "Owner session expired. Please sign in again." }, 401);
      const ownerId = userData.user.id;
      const sourceId = safeText(body?.sourceId, 80);
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(sourceId)) return json({ error: "Invalid device source." }, 400);
      const input = Array.isArray(body?.records) ? body.records.slice(0, 500) : [];
      const shopMeta = body?.shop && typeof body.shop === "object" ? body.shop : {};
      const shopId = await stableShopId({
        shopName: shopMeta.name || input[0]?.shopName || "Dukaan",
        shopPhone: shopMeta.phone || input[0]?.shopPhone || "",
        shopAddress: shopMeta.address || input[0]?.shopAddress || ""
      });
      const rows: any[] = [];
      for (const record of input) {
        const phone = normalizePhone(record?.phone);
        if (!phone || !safeText(record?.customerId, 120)) continue;
        const transactions = Array.isArray(record?.transactions) ? record.transactions.slice(0, 1000).map(safeTransaction) : [];
        const reminders = Array.isArray(record?.reminders) ? record.reminders.slice(0, 200).map(safeReminder) : [];
        rows.push({
          owner_id: ownerId,
          source_id: sourceId,
          phone_hash: await phoneHash(phone),
          shop_id: await stableShopId(record),
          customer_name: safeText(record?.customerName || "Customer", 120) || "Customer",
          shop_name: safeText(record?.shopName || "Dukaan", 120) || "Dukaan",
          shop_owner: safeText(record?.shopOwner || "Shop Owner", 120) || "Shop Owner",
          shop_phone: normalizePhone(record?.shopPhone) || "",
          shop_address: safeText(record?.shopAddress, 240),
          transactions,
          reminders,
          updated_at: new Date().toISOString()
        });
      }
      const unique = new Map(rows.map(row => [`${row.phone_hash}:${row.shop_id}`, row]));
      const cleanRows = Array.from(unique.values());
      if (cleanRows.length) {
        const { error: upsertError } = await admin.from("dk_customer_portal_records")
          .upsert(cleanRows, { onConflict: "owner_id,phone_hash,source_id,shop_id" });
        if (upsertError) {
          console.error("portal publish failed", upsertError);
          return json({ error: "Could not publish customer portal records." }, 503);
        }
      }
      const { data: existing, error: listError } = await admin.from("dk_customer_portal_records")
        .select("phone_hash,shop_id").eq("owner_id", ownerId).eq("source_id", sourceId);
      if (listError) return json({ error: "Could not reconcile customer portal records." }, 503);
      const keep = new Set(cleanRows.map(row => `${row.phone_hash}:${row.shop_id}`));
      const stale = (existing ?? []).filter((row: any) => !keep.has(`${String(row.phone_hash)}:${String(row.shop_id)}`));
      for (const row of stale) {
        const { error } = await admin.from("dk_customer_portal_records")
          .delete().eq("owner_id", ownerId).eq("source_id", sourceId).eq("phone_hash", String(row.phone_hash)).eq("shop_id", String(row.shop_id));
        if (error) return json({ error: "Could not reconcile deleted customer records." }, 503);
      }
      // Publish a separate family account for this shop and this device source.
      const monthKey = indiaMonthKey();
      const sourceFamilies = Array.isArray(body?.familyAccounts) ? body.familyAccounts.slice(0, 500) : [];
      const portalByCustomerId = new Map<string, any>();
      for (const record of input) {
        const id = safeText(record?.customerId, 120);
        const phone = normalizePhone(record?.phone);
        if (id && phone) portalByCustomerId.set(id, { phone, name: safeText(record?.customerName || "Customer", 120) });
      }
      const familyRows: any[] = [];
      for (const family of sourceFamilies) {
        const familyId = safeText(family?.id, 120);
        const familyName = safeText(family?.name || "Family Account", 100);
        const monthlyLimit = Math.max(0, Number(family?.monthlyLimit) || 0);
        if (!familyId || !monthlyLimit || !Array.isArray(family?.members)) continue;
        const members: any[] = [];
        for (const member of family.members.slice(0, 100)) {
          const customerId = safeText(member?.customerId, 120);
          const linked = portalByCustomerId.get(customerId);
          if (!linked) continue;
          members.push({
            customer_id: customerId,
            phone_hash: await phoneHash(linked.phone),
            phone_last4: linked.phone.slice(-4),
            name: linked.name,
            individual_limit: Math.max(0, Number(member?.individualLimit) || 0),
            can_purchase: member?.canPurchase !== false,
            current_month_spend: Math.max(0, Number(member?.currentMonthSpend) || 0),
            spend_month: monthKey
          });
        }
        if (!members.length) continue;
        familyRows.push({
          owner_id: ownerId, source_id: sourceId, shop_id: shopId,
          family_id: familyId, family_name: familyName, monthly_limit: monthlyLimit,
          members, updated_at: new Date().toISOString()
        });
      }
      const uniqueFamilies = Array.from(new Map(familyRows.map(row => [row.family_id, row])).values());
      if (uniqueFamilies.length) {
        const { error: familyUpsertError } = await admin.from("dk_customer_family_accounts")
          .upsert(uniqueFamilies, { onConflict: "owner_id,source_id,shop_id,family_id" });
        if (familyUpsertError) {
          console.error("family account publish failed", familyUpsertError);
          return json({ error: "Could not publish family accounts." }, 503);
        }
      }
      const { data: existingFamilies, error: familyListError } = await admin.from("dk_customer_family_accounts")
        .select("family_id").eq("owner_id", ownerId).eq("source_id", sourceId).eq("shop_id", shopId);
      if (familyListError) return json({ error: "Could not reconcile family accounts." }, 503);
      const keepFamilies = new Set(uniqueFamilies.map(row => row.family_id));
      for (const row of existingFamilies ?? []) {
        if (keepFamilies.has(String(row.family_id))) continue;
        const { error: familyDeleteError } = await admin.from("dk_customer_family_accounts")
          .delete().eq("owner_id", ownerId).eq("source_id", sourceId).eq("shop_id", shopId).eq("family_id", String(row.family_id));
        if (familyDeleteError) return json({ error: "Could not remove an old family account." }, 503);
      }
      return json({ ok: true, published: cleanRows.length, removed: stale.length, familyAccounts: uniqueFamilies.length });
    }

    if (action !== "login") return json({ error: "Unknown action." }, 400);
    const phone = normalizePhone(body?.phone);
    const pin = String(body?.pin ?? "");
    if (!phone || pin !== "2007") return json({ error: "Enter a valid 10-digit mobile number and the customer PIN." }, 401);
    const hash = await phoneHash(phone);
    const { data: rows, error } = await admin.from("dk_customer_portal_records")
      .select("owner_id,source_id,shop_id,customer_name,shop_name,shop_owner,shop_phone,shop_address,transactions,reminders,updated_at")
      .eq("phone_hash", hash).order("updated_at", { ascending: false }).limit(500);
    if (error) return json({ error: "Customer records are temporarily unavailable." }, 503);
    const byShop = new Map<string, any>();
    for (const row of rows ?? []) {
      const ownerId = String(row.owner_id ?? "");
      const shopId = String(row.shop_id ?? "legacy-shop");
      const key = `${ownerId}:${shopId}`;
      if (!ownerId || byShop.has(key)) continue;
      const tx = Array.isArray(row.transactions) ? row.transactions : [];
      const { data: familyRows, error: familyError } = await admin.from("dk_customer_family_accounts")
        .select("family_id,family_name,monthly_limit,members,updated_at")
        .eq("owner_id", ownerId).eq("shop_id", shopId).order("updated_at", { ascending: false }).limit(100);
      if (familyError) return json({ error: "Family account details are temporarily unavailable." }, 503);
      const seenFamilies = new Set<string>();
      const families: any[] = [];
      for (const family of familyRows ?? []) {
        const familyId = String(family.family_id ?? "");
        if (!familyId || seenFamilies.has(familyId)) continue;
        const members = Array.isArray(family.members) ? family.members : [];
        if (!members.some((m: any) => String(m.phone_hash ?? "") === hash)) continue;
        seenFamilies.add(familyId);
        const currentMonth = indiaMonthKey();
        const cleanMembers = members.map((m: any) => ({
          name: safeText(m.name || "Family member", 120),
          phone: String(m.phone_hash ?? "") === hash ? phone : "",
          phoneLast4: String(m.phone_hash ?? "").slice(0, 0),
          individualLimit: Math.max(0, Number(m.individual_limit) || 0),
          canPurchase: m.can_purchase !== false,
          currentMonthSpend: String(m.spend_month || "") === currentMonth ? Math.max(0, Number(m.current_month_spend) || 0) : 0
        }));
        families.push({
          id: familyId,
          name: safeText(family.family_name || "Family Account", 100),
          monthlyLimit: Math.max(0, Number(family.monthly_limit) || 0),
          currentMonthSpend: cleanMembers.reduce((sum: number, m: any) => sum + m.currentMonthSpend, 0),
          members: cleanMembers
        });
      }
      byShop.set(key, {
        customer: { name: String(row.customer_name ?? "Customer"), phone },
        shop: {
          name: String(row.shop_name ?? "Dukaan"),
          owner: String(row.shop_owner ?? "Shop Owner"),
          phone: String(row.shop_phone ?? ""),
          address: String(row.shop_address ?? "")
        },
        transactions: tx,
        reminders: Array.isArray(row.reminders) ? row.reminders : [],
        familyAccounts: families
      });
    }
    return json({ accounts: Array.from(byShop.values()) });
  } catch (e) {
    console.error("customer-pin-portal error", e);
    return json({ error: "Could not load your Khata. Please try again." }, 500);
  }
});