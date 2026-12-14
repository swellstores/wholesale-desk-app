import { deleteRep, saveRep, userOf } from "@/lib/admin";
import { adminContext, backendOf, handle, json, readJson } from "@/lib/swell";

// {name, email, phone}: changes; {me: true|false}: links or unlinks the signed-in store user; {delete: true}: deletes it
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context, user } = await adminContext(request);
    const id = (await params).id;
    const body = await readJson(request);
    return json(body.delete === true ? await deleteRep(backendOf(context), context, id, userOf(user)) : await saveRep(backendOf(context), context, id, body, userOf(user)));
  });
}
