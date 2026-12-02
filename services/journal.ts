import type { AppRecord, Brokerage, Goal } from '../types.ts';
import { mergeRecords, recalibrateAll } from './ledger.ts';

export type Journal = { userId: number; brokerages: Brokerage[]; records: AppRecord[]; goals: Goal[]; trash: AppRecord[] };
export type JournalState = { journal: Journal; revision: number };
export type LegacySource = { data: string | null; trash: string | null };

const defaultBrokerage: Brokerage = {
    id: 'default', name: 'Gestão Profissional', initialBalance: 10, entryMode: 'percentage', entryValue: 10,
    payoutPercentage: 80, stopGainTrades: 3, stopLossTrades: 2, currency: 'USD', dailyGoalMode: 'percentage', dailyGoalValue: 3
};

export function emptyJournal(userId: number): Journal {
    return { userId, brokerages: [defaultBrokerage], records: [], goals: [], trash: [] };
}

export class JournalInputError extends Error {}

function storedArray<T>(value: unknown): T[] {
    if (!Array.isArray(value)) throw new JournalInputError('Dados do histórico inválidos.');
    return value;
}

function readRecords(value: unknown) {
    const records = storedArray<AppRecord>(value);
    for (const record of records) {
        if (!record || typeof record.id !== 'string' || typeof record.brokerageId !== 'string') {
            throw new JournalInputError('Identificador de lançamento inválido.');
        }
        if (record.recordType === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(record.id) && Array.isArray(record.trades) &&
            record.trades.every(trade => trade && typeof trade.id === 'string' && ['win', 'loss'].includes(trade.result) &&
                Number.isFinite(trade.entryValue) && Number.isFinite(trade.payoutPercentage))) continue;
        if ((record.recordType === 'deposit' || record.recordType === 'withdrawal') &&
            typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) && Number.isFinite(record.amountUSD)) continue;
        throw new JournalInputError('Lançamento inválido no histórico.');
    }
    return records;
}

function readJournal(value: unknown, userId: number, sourceId: number, legacy = false): Journal {
    const item = value as Partial<Journal>;
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        (item.userId !== sourceId && !(legacy && item.userId === undefined))) {
        throw new JournalInputError('Histórico inválido para esta conta.');
    }
    const brokerages = storedArray<Brokerage>(legacy && item.brokerages === undefined ? [] : item.brokerages);
    if (!brokerages.every(b => b && typeof b.id === 'string' && typeof b.name === 'string' && Number.isFinite(b.initialBalance))) {
        throw new JournalInputError('Corretoras inválidas no histórico.');
    }
    const goals = storedArray<Goal>(legacy && item.goals === undefined ? [] : item.goals);
    if (!goals.every(goal => goal && typeof goal.id === 'string' && typeof goal.brokerageId === 'string')) {
        throw new JournalInputError('Metas inválidas no histórico.');
    }
    const records = readRecords(legacy && item.records === undefined ? [] : item.records);
    const trash = readRecords(legacy && item.trash === undefined ? [] : item.trash);
    const effectiveBrokerages = brokerages.length ? brokerages : [defaultBrokerage];
    return { userId, brokerages: effectiveBrokerages, records: recalibrateAll(records, effectiveBrokerages), goals, trash };
}

export function readSavedJournal(value: unknown, userId: number): Journal {
    return readJournal(value, userId, userId);
}

export function readLegacyJournal(source: LegacySource, userId: number, legacyId: number) {
    try {
        const data = source.data === null ? {} : JSON.parse(source.data);
        if (data && typeof data === 'object' && !Array.isArray(data) && data.trash === undefined && source.trash !== null) {
            data.trash = JSON.parse(source.trash);
        }
        return readJournal(data, userId, legacyId, true);
    } catch (error) {
        if (error instanceof JournalInputError) throw error;
        throw new JournalInputError('O histórico local precisa de recuperação. Baixe o backup original.');
    }
}

function unseenRecords(incoming: AppRecord[], existing: AppRecord[]) {
    const transactions = new Set<string>();
    const trades = new Set<string>();
    const days = new Set<string>();
    for (const record of existing) {
        const key = JSON.stringify([record.brokerageId, record.id]);
        if (record.recordType === 'day') {
            days.add(key);
            for (const trade of record.trades) trades.add(JSON.stringify([record.brokerageId, trade.id]));
        } else {
            transactions.add(key);
        }
    }
    const result: AppRecord[] = [];
    for (const record of incoming) {
        const key = JSON.stringify([record.brokerageId, record.id]);
        if (record.recordType === 'day') {
            const newTrades = record.trades.filter(trade => {
                const key = JSON.stringify([record.brokerageId, trade.id]);
                if (trades.has(key)) return false;
                trades.add(key);
                return true;
            });
            if (newTrades.length || (!record.trades.length && !days.has(key))) result.push({ ...record, trades: newTrades });
            days.add(key);
        } else {
            if (!transactions.has(key)) result.push(record);
            transactions.add(key);
        }
    }
    return result;
}

export function mergeLegacyJournal(current: Journal | null, imported: Journal): Journal {
    const existing = current?.records ?? [];
    const archived = current?.trash ?? [];
    const incoming = unseenRecords(imported.records, [...existing, ...archived]);
    const incomingTrash = unseenRecords(imported.trash, [...existing, ...archived, ...incoming]);
    const brokerages = [...new Map([...imported.brokerages, ...(current?.brokerages ?? [])].map(b => [b.id, b])).values()];
    const goals = [...new Map([...imported.goals, ...(current?.goals ?? [])].map(g => [g.id, g])).values()];
    return {
        userId: imported.userId, brokerages, goals,
        records: recalibrateAll(mergeRecords(existing, incoming), brokerages),
        trash: mergeRecords(archived, incomingTrash)
    };
}
