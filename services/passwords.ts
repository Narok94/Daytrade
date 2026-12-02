import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export function normalizeUsername(value: unknown) {
    const name = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return /^[a-z0-9_.-]{3,40}$/.test(name) ? name : null;
}

export function validSecret(value: unknown, minimum = 12): value is string {
    return typeof value === 'string' && value.trim().length >= minimum && Buffer.byteLength(value) <= 256;
}

function derive(secret: string, salt: Buffer) {
    return new Promise<Buffer>((resolve, reject) => {
        scrypt(secret, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
            if (error) reject(error);
            else resolve(key);
        });
    });
}

export async function hashSecret(secret: string) {
    const salt = randomBytes(16);
    return `scrypt:${salt.toString('hex')}:${(await derive(secret, salt)).toString('hex')}`;
}

export async function verifySecret(secret: string, stored: string | undefined) {
    const parts = stored?.match(/^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/);
    // Unknown usernames and unconfigured invites still take one password derivation.
    const derived = await derive(secret, parts ? Buffer.from(parts[1], 'hex') : Buffer.alloc(16));
    return parts !== undefined && parts !== null && timingSafeEqual(derived, Buffer.from(parts[2], 'hex'));
}
