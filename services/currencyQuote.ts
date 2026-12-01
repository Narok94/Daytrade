type Quote = { rate: number; date: string; stale: boolean };
let cached: { quote: Quote; expiresAt: number } | undefined;
let pending: Promise<Quote> | undefined;

async function fetchQuote(): Promise<Quote> {
    const response = await fetch('https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/1?formato=json', {
        signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new Error('Falha ao consultar PTAX');
    const quotes = await response.json();
    const latest = quotes?.[0];
    const rate = typeof latest?.valor === 'string' ? Number(latest.valor) : NaN;
    const match = typeof latest?.data === 'string' ? latest.data.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) : null;
    if (!Number.isFinite(rate) || rate <= 0 || !match) {
        throw new Error('Cotação PTAX inválida');
    }
    const [, day, month, year] = match;
    return { rate, date: `${year}-${month}-${day}`, stale: false };
}

export async function getUSDBRLQuote(): Promise<Quote> {
    if (cached && cached.expiresAt > Date.now()) return cached.quote;
    pending ??= fetchQuote().then(quote => {
        cached = { quote, expiresAt: Date.now() + 60 * 60_000 };
        return quote;
    }).catch(error => {
        if (!cached) throw error;
        const quote = { ...cached.quote, stale: true };
        cached = { quote, expiresAt: Date.now() + 60_000 };
        return quote;
    }).finally(() => { pending = undefined; });
    return pending;
}
