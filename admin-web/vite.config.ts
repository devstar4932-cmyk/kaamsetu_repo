import net from 'node:net';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type UserConfig } from 'vite';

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
