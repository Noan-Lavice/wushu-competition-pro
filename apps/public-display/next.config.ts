import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';
const API_PORT = process.env.SERVER_PORT ?? '4000';

/**
 * Écrans publics, servis par le serveur NestJS sous /ecran (export statique,
 * même adresse et même port que l'interface : rien à installer sur le
 * téléviseur, un navigateur suffit).
 *
 * Développement : serveur Next sur le port 3001, API relayée vers le port 4000.
 */
const config: NextConfig = {
  reactStrictMode: true,
  basePath: '/ecran',
  trailingSlash: true,
  images: { unoptimized: true },
  ...(isDev
    ? {
        env: { NEXT_PUBLIC_DEV_API_PORT: API_PORT },
        async rewrites() {
          return [{ source: '/api/:path*', destination: `http://localhost:${API_PORT}/api/:path*`, basePath: false as const }];
        },
      }
    : { output: 'export' as const }),
};

export default config;
