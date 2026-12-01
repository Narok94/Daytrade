import express from 'express';
import type { ErrorRequestHandler, Request, Response } from 'express';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { analyzeChart } from './gemini.ts';
import { getUSDBRLQuote } from './currencyQuote.ts';
import { consumeLimit } from './usageLimit.ts';

const api = express.Router();
const admin = { id: 1, username: 'admin', isAdmin: true, isPaused: false };
const cookieName = 'daytrade_session';
const maxImageBytes = 1024 * 1024;

function credentials() {
    const password = process.env.DAYTRADE_ADMIN_PASSWORD;
    const secret = process.env.DAYTRADE_SESSION_SECRET;
    if (!password || password.length < 12 || !secret || secret.length < 32) return null;
    return { password, signingKey: createHmac('sha256', secret).update(password).digest() };
}

function sign(value: string, key: Buffer) {
    return createHmac('sha256', key).update(value).digest('base64url');
}

function equal(left: string, right: string) {
    const digest = (value: string) => createHash('sha256').update(value).digest();
    return timingSafeEqual(digest(left), digest(right));
}

function authenticated(req: Request) {
    const config = credentials();
    const session = req.headers.cookie?.split(/;\s*/).find(value => value.startsWith(`${cookieName}=`));
    const match = session?.match(/^daytrade_session=(\d{13})\.([\w-]{43})$/);
    if (!config || !match) return false;
    const [, expiry, signature] = match;
    return Number(expiry) > Date.now() && equal(signature, sign(expiry, config.signingKey));
}

function cookieOptions(req: Request) {
    return {
        httpOnly: true, sameSite: 'strict' as const, path: '/',
        secure: Boolean(process.env.VERCEL) || req.secure || process.env.DAYTRADE_SECURE_COOKIES === 'true'
    };
}

async function withinLimit(res: Response, name: string, limit: number, seconds: number) {
    try {
        if (await consumeLimit(name, limit, seconds)) return true;
        res.set('Retry-After', String(seconds)).status(429).json({ error: 'Limite de uso atingido. Tente mais tarde.' });
    } catch {
        res.status(503).json({ error: 'Controle de consumo indisponível.' });
    }
    return false;
}

api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST' && req.get('X-Daytrade-Request') !== '1') {
        res.status(403).json({ error: 'Solicitação inválida.' });
        return;
    }
    next();
});

api.get('/health', (_req, res) => {
    res.json({ status: 'ok', mode: 'local-storage' });
});

api.get('/session', (req, res) => {
    if (authenticated(req)) res.json(admin);
    else res.sendStatus(401);
});

api.post('/login', express.json({ limit: '2kb', inflate: false }), async (req, res) => {
    const config = credentials();
    if (!config) {
        res.status(503).json({ error: 'Acesso ainda não configurado no servidor.' });
        return;
    }
    if (!await withinLimit(res, 'login', 30, 900)) return;
    const { username, password, rememberMe } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' ||
        username.trim().toLowerCase() !== admin.username || !equal(password, config.password)) {
        res.status(401).json({ error: 'Usuário ou senha inválidos.' });
        return;
    }
    const lifetime = (rememberMe === true ? 30 : 0.5) * 86_400_000;
    const expiry = String(Date.now() + lifetime);
    res.cookie(cookieName, `${expiry}.${sign(expiry, config.signingKey)}`, {
        ...cookieOptions(req), ...(rememberMe === true ? { maxAge: lifetime } : {})
    }).json(admin);
});

api.post('/logout', (req, res) => {
    res.clearCookie(cookieName, cookieOptions(req)).sendStatus(204);
});

function requireSession(req: Request, res: Response, next: express.NextFunction) {
    if (authenticated(req)) next();
    else res.status(401).json({ error: 'Faça login novamente.' });
}

api.post('/analyze', requireSession, express.json({ limit: '1400kb', inflate: false }), async (req, res) => {
    const { image, time } = req.body ?? {};
    if (typeof image !== 'string' || image.length > Math.ceil(maxImageBytes / 3) * 4 ||
        !/^[a-zA-Z0-9+/]+={0,2}$/.test(image) || image.length % 4 !== 0 ||
        typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        res.status(400).json({ error: 'Envie uma imagem JPEG de até 1 MB.' });
        return;
    }
    const jpeg = Buffer.from(image, 'base64');
    if (jpeg.length > maxImageBytes || jpeg.length < 5 || jpeg.readUIntBE(0, 3) !== 0xffd8ff ||
        jpeg.readUInt16BE(jpeg.length - 2) !== 0xffd9) {
        res.status(400).json({ error: 'Imagem JPEG inválida.' });
        return;
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        res.status(503).json({ error: 'Gemini ainda não configurado no servidor.' });
        return;
    }
    const requestedAt = Date.now();
    try {
        const result = await analyzeChart(apiKey, image, time, async () =>
            await withinLimit(res, 'gemini:admin:minute', 5, 60) &&
            await withinLimit(res, 'gemini:admin:day', 50, 86_400)
        );
        if (!result) return;
        const entryAt = Math.floor(requestedAt / 60_000) * 60_000 + (result.candleRemainingSeconds < 15 ? 120_000 : 60_000);
        res.json({ ...result, entryAt });
    } catch (error) {
        console.error('Falha na análise Gemini', error instanceof Error ? error.name : 'Erro');
        res.status(502).json({ error: 'Gemini indisponível. Tente novamente.' });
    }
});

api.get('/usd-brl', requireSession, async (_req, res) => {
    try {
        res.json(await getUSDBRLQuote());
    } catch {
        res.status(503).json({ error: 'Cotação USD/BRL indisponível.' });
    }
});

const handleBodyError: ErrorRequestHandler = (error, _req, res, _next) => {
    const status = [400, 413, 415].includes(error.status) ? error.status : 500;
    res.status(status).json({ error: status === 413 ? 'Arquivo maior que o limite permitido.' : 'Solicitação inválida.' });
};
api.use(handleBodyError);
api.use((_req, res) => { res.status(404).json({ error: 'Rota desconhecida.' }); });

export default api;
