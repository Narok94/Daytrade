export async function fetchUSDBRLRate(signal: AbortSignal) {
    const response = await fetch('/api/usd-brl', { signal });
    if (!response.ok) throw new Error('Cotação USD/BRL indisponível');
    const quote = await response.json();
    if (!Number.isFinite(quote.rate) || quote.rate <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(quote.date)) {
        throw new Error('Cotação USD/BRL inválida');
    }
    return quote as { rate: number; date: string; stale: boolean };
}
