import dotenv from 'dotenv';
dotenv.config();

type ExpressApp = (req: any, res: any) => any;

let cachedApp: ExpressApp | null = null;
let initError: { name: string; code?: string; stage: string; message: string } | null = null;

function sanitizeErrorMessage(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw || 'Unknown initialization error');
  return msg
    .replace(/(AIzaSy|sk-or-v1-|gsk_|xai-|Bearer\s+)[A-Za-z0-9._-]+/gi, '[REDACTED]')
    .replace(/"private_key"\s*:\s*"[^"]*"/gi, '"private_key":"[REDACTED]"')
    .slice(0, 300);
}

async function loadApp(): Promise<ExpressApp> {
  if (cachedApp) return cachedApp;
  try {
    const mod = await import('../server/app.js');
    cachedApp = mod.createApp({ serveClientDist: false });
    initError = null;
    return cachedApp;
  } catch (err: any) {
    initError = {
      name: err?.name || 'Error',
      code: typeof err?.code === 'string' ? err.code : undefined,
      stage: 'module_init',
      message: sanitizeErrorMessage(err),
    };
    console.error('[Vercel API Init Error]', JSON.stringify(initError));
    throw err;
  }
}

export default async function handler(req: any, res: any) {
  try {
    const app = await loadApp();
    return app(req, res);
  } catch {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        success: false,
        code: 'SERVER_INIT_FAILED',
        detail: initError,
      })
    );
  }
}
