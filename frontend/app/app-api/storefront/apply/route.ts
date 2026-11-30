import { apply } from "@/lib/storefront";
import { backendOf, handle, json, readJson, storefrontContext } from "@/lib/swell";

// The application form: {company, first_name, last_name, email, ...} → {message} or {errors}
export function POST(request: Request) {
  return handle(async () => {
    const context = await storefrontContext(request);
    const answer = await apply(backendOf(context), context, await readJson(request, 32_000));
    return json(answer, answer.errors ? 422 : 200);
  });
}
