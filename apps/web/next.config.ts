import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';
const API_PORT = process.env.SERVER_PORT ?? '4000';

/**
 * Production : export statique (dossier `out/`) servi par le serveur NestJS
 * sur le même port que l'API → une seule adresse à communiquer aux appareils,
 * aucun serveur Node supplémentaire, fonctionnement hors Internet.
 *
 * Développement : serveur Next sur le port 3000, l'API est relayée vers le
 * serveur NestJS (port 4000).
 */
const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@wcp/ui'],
  trailingSlash: true,
  images: { unoptimized: true },
  ...(isDev
    ? {
        env: { NEXT_PUBLIC_DEV_API_PORT: API_PORT },
        async rewrites() {
          return [{ source: '/api/:path*', destination: `http://localhost:${API_PORT}/api/:path*` }];
        },
      }
    : { output: 'export' as const }),
};

export default config;
