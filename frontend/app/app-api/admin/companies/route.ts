import { listCompanies, makeCompany, userOf } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

// ?tab=&search=&rep=&page=: the companies, or with tab=no_company the wholesale group's customers who have none
export function GET(request: Request) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    return json(await listCompanies(backendOf(context), context, new URL(request.url).searchParams, userOf(user)));
  });
}

// {account_id, name}: Make a company, with that customer as its first buyer
export function POST(request: Request) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    return json(await makeCompany(backendOf(context), context, await readJson(request), userOf(user)));
  });
}
