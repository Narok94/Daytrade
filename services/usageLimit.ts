const localWindows = new Map<string, { count: number; expiresAt: number }>();

export async function consumeLimit(name: string, limit: number, seconds: number): Promise<boolean> {
    const {
        UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, KV_REST_API_URL, KV_REST_API_TOKEN, VERCEL
    } = process.env;
    const explicit = UPSTASH_REDIS_REST_URL || UPSTASH_REDIS_REST_TOKEN;
    const url = explicit ? UPSTASH_REDIS_REST_URL : KV_REST_API_URL;
    const token = explicit ? UPSTASH_REDIS_REST_TOKEN : KV_REST_API_TOKEN;
    const key = `daytrade:${process.env.VERCEL_ENV ?? 'local'}:${name}`;
    if (url && token) {
        const script = `
            local count = redis.call('INCR', KEYS[1])
            if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
            return count
        `;
        const response = await fetch(url, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(['EVAL', script, 1, key, seconds]),
            signal: AbortSignal.timeout(3000)
        });
        if (!response.ok) throw new Error('Limite de uso indisponível');
        const { result } = await response.json();
        if (!Number.isSafeInteger(result) || result < 1) throw new Error('Limite de uso inválido');
        return result <= limit;
    }
    if (VERCEL || url || token) throw new Error('Limite compartilhado não configurado');

    const now = Date.now();
    const window = localWindows.get(key);
    if (window && window.expiresAt > now) return ++window.count <= limit;
    localWindows.set(key, { count: 1, expiresAt: now + seconds * 1000 });
    return true;
}
