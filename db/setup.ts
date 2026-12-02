import { readFile } from 'node:fs/promises';
import { database, transaction } from '../services/database.ts';
import { hashSecret, normalizeUsername, validSecret } from '../services/passwords.ts';

try {
    const mode = process.argv[2];
    const direct = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
    if (!direct || new URL(direct).hostname.includes('-pooler')) throw new Error('Use a conexão direta do banco.');
    delete process.env.DAYTRADE_DATABASE_URL;
    process.env.DATABASE_URL = direct;
    if (mode === 'migrate') {
        const sql = await readFile(new URL('./001_daytrade.sql', import.meta.url), 'utf8');
        await transaction(client => client.query(sql));
        console.log('Esquema Daytrade aplicado.');
    } else if (mode === 'bootstrap') {
        const username = normalizeUsername(process.env.DAYTRADE_BOOTSTRAP_USERNAME);
        const password = process.env.DAYTRADE_BOOTSTRAP_PASSWORD;
        const legacyId = process.env.DAYTRADE_BOOTSTRAP_LEGACY_ID;
        if (!username || !validSecret(password) || (legacyId !== undefined && legacyId !== '' && legacyId !== '1')) {
            throw new Error('Credenciais iniciais inválidas.');
        }
        const hash = await hashSecret(password);
        const created = await transaction(async client => {
            await client.query('LOCK TABLE daytrade.users IN SHARE ROW EXCLUSIVE MODE');
            const result = await client.query(`
                INSERT INTO daytrade.users (username, password_hash, is_admin, legacy_local_id)
                SELECT $1, $2, true, $3 WHERE NOT EXISTS (SELECT 1 FROM daytrade.users WHERE is_admin)
                ON CONFLICT DO NOTHING RETURNING id
            `, [username, hash, legacyId === '1' ? 1 : null]);
            return result.rowCount === 1;
        });
        console.log(created ? 'Administrador inicial criado.' : 'Nenhuma mudança. Já existe um administrador ou uma conta com esse nome.');
    } else {
        throw new Error('Use migrate ou bootstrap.');
    }
} catch {
    console.error('A preparação do banco falhou. Confira a conexão direta, as permissões e a configuração do comando.');
    process.exitCode = 1;
} finally {
    if (process.env.DATABASE_URL) {
        try { await database().end(); } catch { /* Preserva a mensagem sanitizada. */ }
    }
}
