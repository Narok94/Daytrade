import type { AppRecord, Brokerage, DailyRecord, Trade, TransactionRecord } from '../types.ts';

export const recordDate = (record: AppRecord) => record.recordType === 'day' ? record.id : record.date;
export const recordBalance = (record: AppRecord) =>
    record.recordType === 'day' ? record.endBalanceUSD : record.runningBalanceUSD ?? 0;
export const roundMoney = (value: number) => Number(value.toFixed(2));
export const tradeProfit = (trade: Trade) =>
    trade.result === 'win' ? trade.entryValue * trade.payoutPercentage / 100 : -trade.entryValue;

export function compareRecords(a: AppRecord, b: AppRecord) {
    return recordDate(a).localeCompare(recordDate(b)) ||
        Number(a.recordType === 'day') - Number(b.recordType === 'day') ||
        (a.recordType !== 'day' && b.recordType !== 'day' ? (a.timestamp ?? 0) - (b.timestamp ?? 0) : 0);
}

export function balanceThrough(records: AppRecord[], brokerage: Brokerage, date: string, inclusive = true) {
    const last = records.filter(record => record.brokerageId === brokerage.id &&
        (inclusive ? recordDate(record) <= date : recordDate(record) < date)).sort(compareRecords).at(-1);
    return last ? recordBalance(last) : brokerage.initialBalance;
}

export function recalibrateHistory(records: AppRecord[], brokerage: Brokerage): AppRecord[] {
    const byDate = new Map<string, AppRecord[]>();
    for (const record of records.filter(record => record.brokerageId === brokerage.id).sort(compareRecords)) {
        const date = recordDate(record);
        const day = byDate.get(date) ?? [];
        day.push(record);
        byDate.set(date, day);
    }

    let balance = roundMoney(brokerage.initialBalance);
    const updated = records.filter(record => record.brokerageId !== brokerage.id);
    for (const day of byDate.values()) {
        const opening = balance;
        const dailyRows = day.filter((record): record is DailyRecord => record.recordType === 'day');
        const daily = dailyRows.length > 1 ? mergeRecords(dailyRows, [])[0] as DailyRecord : dailyRows[0];
        const transactions = day.filter((record): record is TransactionRecord => record.recordType !== 'day');
        const events = [
            ...(daily?.trades ?? []).map(trade => ({ trade, time: trade.timestamp ?? 0 })),
            ...transactions.map(transaction => ({ transaction, time: transaction.timestamp ?? 0 }))
        ].sort((a, b) => a.time - b.time);
        let rawProfit = 0;
        let cashFlow = 0;
        for (const event of events) {
            if ('trade' in event) {
                rawProfit += tradeProfit(event.trade);
            } else {
                const transaction = event.transaction;
                cashFlow += transaction.recordType === 'deposit' ? transaction.amountUSD : -transaction.amountUSD;
                updated.push({ ...transaction, runningBalanceUSD: roundMoney(opening + cashFlow + roundMoney(rawProfit)) });
            }
        }
        const netProfitUSD = roundMoney(rawProfit);
        balance = roundMoney(opening + cashFlow + netProfitUSD);
        if (daily) {
            const winCount = daily.trades.filter(trade => trade.result === 'win').length;
            updated.push({ ...daily, startBalanceUSD: opening, endBalanceUSD: balance, netProfitUSD,
                winCount, lossCount: daily.trades.length - winCount });
        }
    }
    return updated;
}

export function recalibrateAll(records: AppRecord[], brokerages: Brokerage[]) {
    return brokerages.reduce((current, brokerage) => recalibrateHistory(current, brokerage), records);
}

export function mergeRecords(current: AppRecord[], archived: AppRecord[]): AppRecord[] {
    const merged = new Map<string, AppRecord>();
    for (const record of [...archived, ...current]) {
        const key = JSON.stringify([record.brokerageId, record.recordType, record.id]);
        const previous = merged.get(key);
        if (record.recordType === 'day' && previous?.recordType === 'day') {
            const trades = new Map([...previous.trades, ...record.trades].map(trade => [trade.id, trade]));
            merged.set(key, { ...record, trades: [...trades.values()].sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0)) });
        } else {
            merged.set(key, record);
        }
    }
    return [...merged.values()];
}
