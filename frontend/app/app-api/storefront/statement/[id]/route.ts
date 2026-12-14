import { statementResponse } from "@/lib/statement-route";

// A company's statement from a signed link (/.swell/apps/wholesale_desk/statement/<company>?t=<token>)
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return statementResponse(request, (await params).id);
}
