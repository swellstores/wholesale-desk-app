import { invitation, joinCompany } from "@/lib/storefront";
import { backendOf, handle, json, readJson, storefrontContext } from "@/lib/swell";

// An invitation link (?invite=<id>.<token>): whose invitation it is and whether the signed-in account can accept it
export function GET(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    return json(await invitation(backendOf(context), context, new URL(request.url).searchParams.get("invite")));
  });
}

// Accept {invite}: the signed-in account joins the company → {message, reload} or {errors}
export function POST(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    const answer = await joinCompany(backendOf(context), context, await readJson(request, 2_000));
    return json(answer, answer.errors ? 422 : 200);
  });
}
