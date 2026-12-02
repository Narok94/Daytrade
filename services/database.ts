import pg from 'pg';
import type { PoolClient } from 'pg';

let pool: pg.Pool | undefined;

export function database() {
    if (!pool) {
        const connectionString = process.env.DAYTRADE_DATABASE_URL || process.env.DATABASE_URL;
        if (!connectionString) throw new Error('DATABASE_URL ausente');
        const url = new URL(connectionString);
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
        if (!local) {
            // Preserve certificate and hostname verification on Neon connections.
            url.searchParams.delete('sslmode');
            url.searchParams.delete('sslrootcert');
            url.searchParams.delete('sslcert');
            url.searchParams.delete('sslkey');
            url.searchParams.delete('ssl');
            url.searchParams.delete('uselibpqcompat');
        }
        pool = new pg.Pool({
            connectionString: url.toString(),
            ssl: local ? undefined : { rejectUnauthorized: true },
            enableChannelBinding: !local,
            max: 4,
            connectionTimeoutMillis: 5000,
            query_timeout: 12000,
            idleTimeoutMillis: 10000
        });
        pool.on('error', () => console.error('Conexão ociosa do banco interrompida.'));
    }
    return pool;
}

export async function transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await database().connect();
    let releaseError: Error | undefined;
    try {
        await client.query('BEGIN');
        const result = await run(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        try {
            await client.query('ROLLBACK');
        } catch {
            releaseError = new Error('Falha ao reverter transação');
        }
        throw error;
    } finally {
        client.release(releaseError);
    }
}
