import type { IncomingMessage, ServerResponse } from "node:http";
export function companyIdentityMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void;
