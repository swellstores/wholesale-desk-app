import { companyAction } from "@/lib/storefront";
import { backendOf, handle, json, readJson, storefrontContext } from "@/lib/swell";

// A company admin's changes: invite {email, role}, remove {member} or {invite}, location {id?, delete?, name, …}
// → {message, reload} or {errors}
export function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return handle(async () => {
    const context = await storefrontContext(request);
    const answer = await companyAction(backendOf(context), context, (await params).action, await readJson(request, 8_000));
    return json(answer, answer.errors ? 422 : 200);
  });
}
