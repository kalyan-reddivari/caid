import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Dev only: runs the email functions in api/mail/ inside `npm run dev`, the way Vercel runs them in
// production. Their settings come from .env (SMTP_USER, SMTP_PASS, SUPABASE_SECRET_KEY, ...; see README.md).
// Keys copied from .env, so an edit to .env (which restarts the dev server) replaces them, while
// variables set in the shell itself still win. Kept on globalThis because Vite reloads this file on restart.
const fromDotEnv = (globalThis.__caidMailEnvKeys ||= new Set());

function mailFunctions(env) {
  return {
    name: 'caid-mail-functions',
    apply: 'serve',
    configureServer(server) {
      for (const k of fromDotEnv) {
        if (!(k in env)) { delete process.env[k]; fromDotEnv.delete(k); } // removed from .env
      }
      for (const [k, v] of Object.entries(env)) {
        if (!/^(SMTP_|SUPABASE_SECRET_KEY$|SUPABASE_URL$|CONTACT_TO$|CAREERS_TO$)/.test(k)) continue;
        if (process.env[k] === undefined || fromDotEnv.has(k)) {
          process.env[k] = v;
          fromDotEnv.add(k);
        }
      }
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/api\/mail\/(contact|apply)(?:\?.*)?$/.exec(req.url || '');
        if (!m) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/mail/${m[1]}.js`);
          await mod.default(req, res);
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig(({ mode, isSsrBuild }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Public pages load as separate chunks in the browser, but are bundled in directly for the
  // build-time prerender (see scripts/prerender.mjs), which has to render them synchronously.
  const sitePages = isSsrBuild ? './src/sitePages.server.js' : './src/sitePages.client.js';
  return {
    plugins: [react(), mailFunctions(env)],
    resolve: {
      alias: { '@site-pages': fileURLToPath(new URL(sitePages, import.meta.url)) },
    },
    server: {
      port: 5173,
      proxy: {
        // Dev only: forwards the portal's /api calls to the backend project (/api/mail is handled above).
        '/api': { target: env.DEV_API_PROXY || 'http://localhost:8080', changeOrigin: true },
      },
    },
  };
});
