import type { IncomingMessage, ServerResponse } from 'node:http';
export function brainMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void): void;
export function isRecentSourceSave(path: string): boolean;
