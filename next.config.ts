import type { NextConfig } from 'next';

// basePath prefixes routes and /_next assets. assetPrefix is left unset so the
// two are not combined into a double prefix. NEXT_PUBLIC_BASE_PATH='' opts out.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '/grok_bot_testing';

const nextConfig: NextConfig = {
  output: 'export',
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
