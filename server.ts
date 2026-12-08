import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequest as handlePushDispatch } from './functions/api/push-dispatch.ts';
import { onRequest as handleSheetsInquiry } from './functions/api/sheets-inquiry.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function buildWebRequest(req: express.Request): Request {
  const protocol = req.protocol || 'http';
  const host = req.get('host') || 'localhost:3000';
  const url = `${protocol}://${host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      value.forEach((v) => headers.append(key, v));
    } else if (typeof value === 'string') {
      headers.set(key, value);
    }
  }

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  const body = hasBody && req.body !== undefined ? JSON.stringify(req.body) : undefined;

  return new Request(url, {
    method,
    headers,
    body,
  });
}

async function sendWebResponse(res: express.Response, webRes: Response): Promise<void> {
  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const text = await webRes.text();
  res.send(text);
}

async function startServer(): Promise<void> {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const isProduction = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '1mb' }));

  app.all('/api/push-dispatch', async (req, res) => {
    try {
      const webReq = buildWebRequest(req);
      const webRes = await handlePushDispatch({
        request: webReq,
        env: {
          VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
          VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
          VAPID_SUBJECT: process.env.VAPID_SUBJECT,
          VITE_FIREBASE_API_KEY: process.env.VITE_FIREBASE_API_KEY,
          VITE_FIREBASE_PROJECT_ID: process.env.VITE_FIREBASE_PROJECT_ID,
          VITE_FIREBASE_DATABASE_ID: process.env.VITE_FIREBASE_DATABASE_ID,
        },
      });
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'PUSH_SERVER_ERROR' });
    }
  });

  app.all('/api/sheets-inquiry', async (req, res) => {
    try {
      const webReq = buildWebRequest(req);
      const webRes = await handleSheetsInquiry({
        request: webReq,
        env: {
          GOOGLE_SHEETS_READONLY_URL: process.env.GOOGLE_SHEETS_READONLY_URL,
          GOOGLE_SHEETS_SPREADSHEET_ID: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
        },
      });
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'SHEETS_SERVER_ERROR' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portal server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
