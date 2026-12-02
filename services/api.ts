import express from 'express';
import type { ErrorRequestHandler, Response } from 'express';
import auth, { requireSession, sessionUser } from './authAPI.ts';
import journals from './journalAPI.ts';
import { analyzeChart } from './gemini.ts';
import { getUSDBRLQuote } from './currencyQuote.ts';
import { consumeLimit } from './usageLimit.ts';

const api = express.Router();
const maxImageBytes = 1024 * 1024;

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
    res.json({ status: 'ok', mode: 'neon' });
});
api.use(auth, journals);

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
    const userId = sessionUser(res).id;
    try {
        const result = await analyzeChart(apiKey, image, time, async () =>
            await withinLimit(res, `gemini:${userId}:minute`, 5, 60) &&
            await withinLimit(res, 'gemini:day:total', 50, 86_400)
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
    if (res.headersSent) {
        _next(error);
        return;
    }
    const status = [400, 413, 415].includes(error.status) ? error.status : 503;
    if (status === 503) console.error('Falha no serviço de dados:', error instanceof Error ? error.name : 'Erro');
    const message = status === 503 ? 'Serviço de dados temporariamente indisponível.'
        : status === 413 ? 'Arquivo maior que o limite permitido.' : 'Solicitação inválida.';
    res.status(status).json({ error: message });
};
api.use(handleBodyError);
api.use((_req, res) => { res.status(404).json({ error: 'Rota desconhecida.' }); });

export default api;
