import { getApplication } from "@/lib/admin";
import { adminContext, backendOf, handle, json } from "@/lib/swell";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { context } = await adminContext(request);
    return json(await getApplication(backendOf(context), context, (await params).id));
  });
}
