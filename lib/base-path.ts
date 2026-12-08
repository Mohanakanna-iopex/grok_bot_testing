// Matches next.config.ts. A raw <script src> is not rewritten by basePath.
export function withBasePath(assetPath: string): string {
  const configured = process.env.NEXT_PUBLIC_BASE_PATH ?? '/grok_bot_testing';
  const prefix = configured === '/' ? '' : configured.replace(/\/$/, '');
  const suffix = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return prefix ? prefix + suffix : suffix;
}
