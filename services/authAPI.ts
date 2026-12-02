import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import type { User } from '../types.ts';
import { database, transaction } from './database.ts';
import { hashSecret, normalizeUsername, validSecret, verifySecret } from './passwords.ts';

const auth = express.Router();
const body = express.json({ limit: '4kb', inflate: false });
const fields = 'id, username, is_admin AS "isAdmin", is_paused AS "isPaused", created_at AS "createdAt", last_login_at AS "lastLoginAt"';
const sessionFields = `${fields}, legacy_local_id AS "legacyLocalId"`;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function secureCookie(req: Request) {
    return Boolean(process.env.VERCEL) || req.secure || process.env.DAYTRADE_SECURE_COOKIES === 'true';
}

function cookie(req: Request) {
    const secure = secureCookie(req);
    return {
        name: secure ? '__Host-daytrade_session' : 'daytrade_session_v2',
        options: { secure, httpOnly: true, sameSite: 'strict' as const, path: '/' }
    };
}

function sessionHash(req: Request) {
    const prefix = cookie(req).name + '=';
    const value = req.get('Cookie')?.split(/;\s*/).find(item => item.startsWith(prefix))?.slice(prefix.length);
    return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? digest(value) : null;
}

export function sessionUser(res: Response) {
    return res.locals.user as User;
}

export async function requireSession(req: Request, res: Response, next: NextFunction) {
    const token = sessionHash(req);
    const user = token && (await database().query<User>(`
        SELECT ${sessionFields} FROM daytrade.users
        WHERE NOT is_paused AND id = (
            SELECT user_id FROM daytrade.sessions WHERE token_hash = $1 AND expires_at > now()
        )
    `, [token])).rows[0];
    if (!user) {
        res.status(401).json({ error: 'Faça login novamente.' });
        return;
    }
    res.locals.user = user;
    next();
}

function requireAdmin(_req: Request, res: Response, next: NextFunction) {
    if (sessionUser(res).isAdmin === true) next();
    else res.status(403).json({ error: 'Acesso restrito a administradores.' });
}

async function authLimit(res: Response, key: string, maximum: number) {
    const interval = 900;
    const { rows } = await database().query<{ count: number }>(`
        INSERT INTO daytrade.auth_limits AS limits (key, count, expires_at)
        VALUES ($1, 1, now() + $2 * interval '1 second')
        ON CONFLICT (key) DO UPDATE SET
            count = CASE WHEN limits.expires_at <= now() THEN 1 ELSE least(limits.count + 1, $3 + 1) END,
            expires_at = CASE WHEN limits.expires_at <= now() THEN excluded.expires_at ELSE limits.expires_at END
        RETURNING count
    `, [key, interval, maximum]);
    if (rows[0].count <= maximum) return true;
    res.set('Retry-After', String(interval)).status(429).json({ error: 'Limite de tentativas atingido. Tente mais tarde.' });
    return false;
}

auth.get('/session', requireSession, (_req, res) => {
    res.json(sessionUser(res));
});

auth.post('/login', body, async (req, res) => {
    const { username, password, rememberMe } = req.body ?? {};
    const name = normalizeUsername(username);
    if (!name || !validSecret(password)) {
        res.status(401).json({ error: 'Usuário ou senha inválidos.' });
        return;
    }
    if (!await authLimit(res, 'login', 90)) return;
    const { rows } = await database().query<{ id: number; password_hash: string }>(
        'SELECT id, password_hash FROM daytrade.users WHERE username = $1', [name]
    );
    const account = rows[0];
    if (account && !await authLimit(res, `login:${account.id}`, 15)) return;
    if (!await verifySecret(password, account?.password_hash) || !account) {
        res.status(401).json({ error: 'Usuário ou senha inválidos.' });
        return;
    }

    const token = randomBytes(32).toString('base64url');
    const lifetime = (rememberMe === true ? 30 : 0.5) * 86_400_000;
    const current = sessionHash(req);
    const user = await transaction(async client => {
        const result = await client.query<User>(`
            UPDATE daytrade.users SET last_login_at = now()
            WHERE id = $1 AND password_hash = $2 AND NOT is_paused
            RETURNING ${sessionFields}
        `, [account.id, account.password_hash]);
        if (!result.rowCount) return null;
        await client.query('DELETE FROM daytrade.sessions WHERE (user_id = $1 AND expires_at <= now()) OR token_hash = $2', [account.id, current]);
        await client.query('INSERT INTO daytrade.sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
            [digest(token), account.id, new Date(Date.now() + lifetime)]);
        return result.rows[0];
    });
    if (!user) {
        res.status(401).json({ error: 'Usuário ou senha inválidos.' });
        return;
    }
    const { name: cookieName, options } = cookie(req);
    res.cookie(cookieName, token, { ...options, ...(rememberMe === true ? { maxAge: lifetime } : {}) }).json(user);
});

auth.post('/logout', async (req, res) => {
    const token = sessionHash(req);
    if (token) await database().query('DELETE FROM daytrade.sessions WHERE token_hash = $1', [token]);
    const { name, options } = cookie(req);
    res.clearCookie(name, options).sendStatus(204);
});

auth.post('/register', body, async (req, res) => {
    const { username, password, keyword } = req.body ?? {};
    const name = normalizeUsername(username);
    if (!name || !validSecret(password) || !validSecret(keyword, 16)) {
        res.status(400).json({ error: 'Use um usuário válido, senha de pelo menos 12 caracteres e um convite.' });
        return;
    }
    if (!await authLimit(res, 'register', 30)) return;
    const settings = await database().query<{ secret_hash: string }>(
        "SELECT secret_hash FROM daytrade.settings WHERE key = 'registration_keyword'"
    );
    const invite = settings.rows[0]?.secret_hash;
    if (!await verifySecret(keyword.trim(), invite)) {
        res.status(403).json({ error: 'Convite inválido ou cadastro indisponível.' });
        return;
    }
    const passwordHash = await hashSecret(password);
    const result = await transaction(async client => {
        const current = await client.query(
            "SELECT 1 FROM daytrade.settings WHERE key = 'registration_keyword' AND secret_hash = $1 FOR SHARE", [invite]
        );
        if (!current.rowCount) return false;
        const inserted = await client.query(
            'INSERT INTO daytrade.users (username, password_hash) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id',
            [name, passwordHash]
        );
        return inserted.rowCount === 1;
    });
    if (result) res.status(201).json({ message: 'Cadastro concluído. Entre com sua senha.' });
    else res.status(409).json({ error: 'Não foi possível criar a conta com esses dados.' });
});

const admin = express.Router();
admin.use(requireSession, requireAdmin);

admin.get('/get-users', async (_req, res) => {
    const { rows } = await database().query<User>(`SELECT ${fields} FROM daytrade.users ORDER BY id`);
    res.json({ users: rows });
});

admin.get('/get-system-settings', async (_req, res) => {
    const settings = await database().query("SELECT 1 FROM daytrade.settings WHERE key = 'registration_keyword'");
    res.json({ registrationEnabled: Boolean(settings.rowCount) });
});

admin.post('/update-system-settings', body, async (req, res) => {
    const { key, value } = req.body ?? {};
    if (key !== 'registration_keyword' || !validSecret(value, 16)) {
        res.status(400).json({ error: 'Use uma palavra-chave de pelo menos 16 caracteres.' });
        return;
    }
    await database().query(`
        INSERT INTO daytrade.settings (key, secret_hash) VALUES ('registration_keyword', $1)
        ON CONFLICT (key) DO UPDATE SET secret_hash = excluded.secret_hash
    `, [await hashSecret(value.trim())]);
    res.json({ message: 'Palavra-chave atualizada com sucesso.' });
});

function validId(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

admin.post('/toggle-pause', body, async (req, res) => {
    const { targetUserId, isPaused } = req.body ?? {};
    if (!validId(targetUserId) || typeof isPaused !== 'boolean') {
        res.status(400).json({ error: 'Usuário ou status inválido.' });
        return;
    }
    const updated = await transaction(async client => {
        const result = await client.query('UPDATE daytrade.users SET is_paused = $2 WHERE id = $1 AND NOT is_admin', [targetUserId, isPaused]);
        if (result.rowCount && isPaused) await client.query('DELETE FROM daytrade.sessions WHERE user_id = $1', [targetUserId]);
        return result.rowCount;
    });
    if (!updated) res.status(404).json({ error: 'Usuário indisponível para esta ação.' });
    else res.json({ message: isPaused ? 'Usuário pausado.' : 'Usuário reativado.' });
});

admin.post('/reset-password', body, async (req, res) => {
    const { targetUserId, newPassword } = req.body ?? {};
    if (!validId(targetUserId) || !validSecret(newPassword)) {
        res.status(400).json({ error: 'Use uma senha de pelo menos 12 caracteres.' });
        return;
    }
    const passwordHash = await hashSecret(newPassword);
    const updated = await transaction(async client => {
        const result = await client.query(
            'UPDATE daytrade.users SET password_hash = $2 WHERE id = $1 AND (NOT is_admin OR id = $3)',
            [targetUserId, passwordHash, sessionUser(res).id]
        );
        if (result.rowCount) await client.query('DELETE FROM daytrade.sessions WHERE user_id = $1', [targetUserId]);
        return result.rowCount;
    });
    if (!updated) res.status(404).json({ error: 'Usuário indisponível para esta ação.' });
    else res.json({ message: 'Senha redefinida. As sessões desse usuário foram encerradas.' });
});

auth.use('/admin', admin);
export default auth;
