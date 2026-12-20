import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type UserConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function hydrateLocalFirebaseEnv(): void {
  const localAdminCfg = path.resolve(__dirname, 'src', 'firebase-config.json');
  const rootCfg = path.resolve(__dirname, '..', 'firebase-applet-config.json');
  const candidate = fs.existsSync(localAdminCfg)
    ? localAdminCfg
    : fs.existsSync(rootCfg)
      ? rootCfg
      : '';
  if (!candidate) return;
  try {
    const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8')) as Record<string, unknown>;
    const mappings: Array<[string, string]> = [
      ['VITE_FIREBASE_API_KEY', 'apiKey'],
      ['VITE_FIREBASE_AUTH_DOMAIN', 'authDomain'],
      ['VITE_FIREBASE_PROJECT_ID', 'projectId'],
      ['VITE_FIREBASE_STORAGE_BUCKET', 'storageBucket'],
      ['VITE_FIREBASE_MESSAGING_SENDER_ID', 'messagingSenderId'],
      ['VITE_FIREBASE_APP_ID', 'appId'],
      ['VITE_FIREBASE_FIRESTORE_DATABASE_ID', 'firestoreDatabaseId'],
    ];
    for (const [envKey, jsonKey] of mappings) {
      if (!process.env[envKey] && typeof parsed[jsonKey] === 'string' && parsed[jsonKey]) {
        process.env[envKey] = parsed[jsonKey] as string;
      }
    }
  } catch {
    // Ignore malformed local fallback file
  }
}

function isTcpPortOpen(host: string, port: number, timeoutMs = 180): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (ok: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function resolveAdminProxyTarget(): Promise<string> {
  const explicit = (process.env.SPRING_BOOT_URL || process.env.KAAMSETU_API_URL || '').trim();
  if (explicit) return explicit;
  if (await isTcpPortOpen('127.0.0.1', 8080)) {
    return 'http://127.0.0.1:8080';
  }
  return 'http://127.0.0.1:3000';
}

export default defineConfig(async (): Promise<UserConfig> => {
  hydrateLocalFirebaseEnv();
  const apiTarget = await resolveAdminProxyTarget();
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    server: {
      port: 3001,
      host: '0.0.0.0',
      allowedHosts: true as const,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          timeout: 120000,
          proxyTimeout: 120000,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('origin', 'http://localhost:3001');
            });
            proxy.on('error', (err, _req, res) => {
              if ('writeHead' in res && !res.headersSent) {
                res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(
                  JSON.stringify({
                    error: `Admin /api proxy could not reach backend at ${apiTarget} (${err.message}). Confirm the backend is running on port 8080 or 3000.`,
                  })
                );
              }
            });
          },
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
