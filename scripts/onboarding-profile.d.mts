import type { IncomingMessage, ServerResponse } from "node:http";
export function onboardingProfileMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void;
