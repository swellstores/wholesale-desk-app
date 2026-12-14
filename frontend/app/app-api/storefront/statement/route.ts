import { statementResponse } from "@/lib/statement-route";

// The signed-in buyer's statement, through the storefront's app proxy (/.swell/apps/wholesale_desk/statement)
export function GET(request: Request) {
  return statementResponse(request, null);
}
