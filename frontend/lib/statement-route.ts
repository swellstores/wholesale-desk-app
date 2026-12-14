// The statement page's request handling, for /statement (the signed-in buyer's company) and /statement/<company>?t=
// (a signed link from the monthly statement email, or a signed-in member of that company). Never cached; never indexed.
import { SwellError } from "@swell/apps-sdk";
import { companyOfAccount, isApprovedBuyer, readAccount } from "../../functions/lib/companies";
import { storeLocaleOf } from "../../functions/lib/money";
import { statementOf } from "../../functions/lib/statements";
import { statementHtml } from "./statement-page";
import { backendOf, storefrontContext } from "./swell";
import { ID, invoiceKey, invoiceToken, isObj, pathsOf, settingsOf, verifyStatementToken, type Obj } from "./wholesale";

const HEADERS = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const page = (status: number, title: string, text: string) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 16px"><h1 style="font-size:20px">${title}</h1><p>${text}</p></body></html>`,
    { status, headers: HEADERS },
  );
const SIGN_IN = "This statement link has expired or isn't valid. Sign in to your account to see your statement, or ask the store for a new link.";

export async function statementResponse(request: Request, id: string | null): Promise<Response> {
  try {
    const context = await storefrontContext(request);
    const backend = backendOf(context);
    const paths = pathsOf(context);
    let company: Obj | null = null;
    if (id === null) {
      // the signed-in buyer's own company
      const account = context.accountId ? await readAccount(backend, String(context.accountId)) : null;
      const found = await companyOfAccount(backend, account);
      if (!found || !isApprovedBuyer(account, found)) return page(403, "Sign in to see your statement", "Your statement is for approved business accounts. Sign in to the account your business uses.");
      company = found;
    } else {
      if (!ID.test(id)) return page(404, "Statement not found", "This link doesn't match a statement.");
      const found = (await backend.get(`${paths.companies}/${id}`, { fields: "id,name,vat_number,member_ids,approved_at" })) as Obj | null;
      if (!isObj(found) || !found.id) return page(404, "Statement not found", "This link doesn't match a statement.");
      const token = new URL(request.url).searchParams.get("t");
      const key = token ? await invoiceKey(backend, paths) : null;
      let allowed = Boolean(key && (await verifyStatementToken(key, id, token)));
      if (!allowed && context.accountId) allowed = Array.isArray(found.member_ids) && found.member_ids.map(String).includes(String(context.accountId));
      if (!allowed) return page(403, "Sign in to see this statement", SIGN_IN);
      company = found;
    }

    const companyId = String(company.id);
    const [settings, store, key] = await Promise.all([
      settingsOf(backend),
      backend.get("/settings/store").catch(() => null),
      invoiceKey(backend, paths).catch(() => null),
    ]);
    const statement = await statementOf(backend, companyId, settings.invoice_prefix);
    const links = new Map<string, string>();
    if (key) for (const l of statement.open) links.set(l.order_id, `/.swell/apps/${context.appId}/invoice/${l.order_id}?t=${await invoiceToken(key, l.order_id)}`);
    const s: Obj = isObj(store) ? (isObj(store.store) ? store.store : store) : {};
    return new Response(
      statementHtml({
        store: { name: String(s.name ?? ""), remit_to: settings.remit_to, how_to_pay: settings.how_to_pay, vat_number: settings.vat_number },
        company: String(company.name ?? ""),
        vat_number: typeof company.vat_number === "string" && company.vat_number ? company.vat_number : null,
        currency: storeLocaleOf(store).currency,
        statement,
        invoiceUrl: (orderId) => links.get(orderId) ?? null,
      }),
      { headers: HEADERS },
    );
  } catch (error) {
    if (error instanceof SwellError && error.status && error.status < 500) return page(error.status, "Statement unavailable", "Open your statement from your account page or the link in your email.");
    console.error(error);
    return page(500, "Something went wrong", "Please try again in a minute.");
  }
}
