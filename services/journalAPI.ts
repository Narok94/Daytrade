import express from 'express';
import type { PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { requireSession, sessionUser } from './authAPI.ts';
import { transaction } from './database.ts';
import { emptyJournal, JournalInputError, mergeLegacyJournal, readLegacyJournal, readSavedJournal } from './journal.ts';
import type { Journal, JournalState, LegacySource } from './journal.ts';

const journals = express.Router();
const body = express.json({ limit: '4mb', inflate: false });
type Row = { payload: Journal; revision: number };

function asState(row: Row | undefined, userId: number): JournalState {
    return { journal: row?.payload ?? emptyJournal(userId), revision: row?.revision ?? 0 };
}

function forUser<T>(userId: number, run: (client: PoolClient) => Promise<T>) {
    return transaction(async client => {
        const { rows } = await client.query<{ enforced: boolean }>(`
            SELECT set_config('daytrade.user_id', $1, true),
                row_security_active('daytrade.journals') AND row_security_active('daytrade.legacy_backups') AS enforced
        `, [String(userId)]);
        if (!rows[0].enforced) throw new Error('O papel do aplicativo precisa respeitar o RLS');
        return run(client);
    });
}

function read(client: PoolClient, userId: number) {
    return client.query<Row>('SELECT payload, revision FROM daytrade.journals WHERE user_id = $1', [userId]);
}

journals.get('/journal', requireSession, async (_req, res) => {
    const { id } = sessionUser(res);
    const result = await forUser(id, client => read(client, id));
    res.json(asState(result.rows[0], id));
});

journals.post('/journal', requireSession, body, async (req, res) => {
    const { id } = sessionUser(res);
    const revision = req.body?.revision;
    if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0 || revision >= 2_147_483_647) {
        res.status(400).json({ error: 'Versão do histórico inválida.' });
        return;
    }
    let payload: Journal;
    try { payload = readSavedJournal(req.body?.journal, id); }
    catch (error) {
        if (!(error instanceof JournalInputError)) throw error;
        res.status(400).json({ error: error.message });
        return;
    }
    const result = await forUser(id, async client => {
        const args = [id, JSON.stringify(payload)];
        const saved = revision === 0
            ? await client.query<Row>(`
                INSERT INTO daytrade.journals (user_id, payload, revision) VALUES ($1, $2, 1)
                ON CONFLICT DO NOTHING RETURNING payload, revision
            `, args)
            : await client.query<Row>(`
                UPDATE daytrade.journals SET payload = $2, revision = revision + 1
                WHERE user_id = $1 AND revision = $3 RETURNING payload, revision
            `, [...args, revision]);
        if (saved.rowCount) return { ok: true, state: asState(saved.rows[0], id) };
        const current = await read(client, id);
        return { ok: false, state: asState(current.rows[0], id) };
    });
    res.status(result.ok ? 200 : 409).json(result.state);
});

journals.post('/journal-migrate', requireSession, body, async (req, res) => {
    const { id, legacyLocalId } = sessionUser(res);
    if (!legacyLocalId) {
        res.status(403).json({ error: 'Esta conta não tem uma origem local vinculada.' });
        return;
    }
    const { data, trash } = req.body ?? {};
    if ((data !== null && typeof data !== 'string') || (trash !== null && typeof trash !== 'string') ||
        (data === null && trash === null)) {
        res.status(400).json({ error: 'Origem do histórico inválida.' });
        return;
    }
    const source: LegacySource = { data, trash };
    let imported: Journal;
    try { imported = readLegacyJournal(source, id, legacyLocalId); }
    catch (error) {
        if (!(error instanceof JournalInputError)) throw error;
        res.status(400).json({ error: error.message });
        return;
    }
    const fingerprint = createHash('sha256').update(JSON.stringify([legacyLocalId, data, trash])).digest('hex');
    const state = await forUser(id, async client => {
        const backup = await client.query(`
            INSERT INTO daytrade.legacy_backups (user_id, fingerprint, legacy_local_id, raw_journal, raw_trash)
            VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING fingerprint
        `, [id, fingerprint, legacyLocalId, data, trash]);
        if (!backup.rowCount) {
            const current = await read(client, id);
            return asState(current.rows[0], id);
        }
        await client.query(`
            INSERT INTO daytrade.journals (user_id, payload) VALUES ($1, $2) ON CONFLICT DO NOTHING
        `, [id, JSON.stringify(emptyJournal(id))]);
        const { rows } = await client.query<Row>(
            'SELECT payload, revision FROM daytrade.journals WHERE user_id = $1 FOR UPDATE', [id]
        );
        const payload = mergeLegacyJournal(rows[0].revision ? rows[0].payload : null, imported);
        const saved = await client.query<Row>(`
            UPDATE daytrade.journals SET payload = $2, revision = revision + 1
            WHERE user_id = $1 RETURNING payload, revision
        `, [id, JSON.stringify(payload)]);
        return asState(saved.rows[0], id);
    });
    res.json(state);
});

export default journals;
