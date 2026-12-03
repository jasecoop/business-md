import type { Connect } from 'vite';
export const companyToolsMiddleware: Connect.NextHandleFunction;
export function disposeLocalTools(): Promise<void>;
