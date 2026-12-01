import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import type { AppRecord, Brokerage, Goal } from '../types.ts';
import { mergeRecords, recalibrateAll } from '../services/ledger';

type Journal = { userId: number; brokerages: Brokerage[]; records: AppRecord[]; goals: Goal[]; trash: AppRecord[] };
type Update<T> = T | ((previous: T) => T);

const defaultBrokerage: Brokerage = {
    id: 'default', name: 'Gestão Profissional', initialBalance: 10, entryMode: 'percentage', entryValue: 10,
    payoutPercentage: 80, stopGainTrades: 3, stopLossTrades: 2, currency: 'USD', dailyGoalMode: 'percentage', dailyGoalValue: 3
};

function storedArray(value: unknown): unknown[] {
    if (!Array.isArray(value)) throw new Error('Dados locais inválidos');
    return value;
}

function readRecords(value: unknown): AppRecord[] {
    return storedArray(value).map(record => {
        const r = record as AppRecord;
        if (!r || typeof r.id !== 'string' || typeof r.brokerageId !== 'string') throw new Error('Registro inválido');
        if (r.recordType === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(r.id) && Array.isArray(r.trades) &&
            r.trades.every(t => t && typeof t.id === 'string' && ['win', 'loss'].includes(t.result) &&
                Number.isFinite(t.entryValue) && Number.isFinite(t.payoutPercentage))) return r;
        if ((r.recordType === 'deposit' || r.recordType === 'withdrawal') &&
            /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(r.amountUSD)) return r;
        throw new Error('Registro inválido');
    });
}

function readJournal(key: string, userId: number): Journal {
    const raw = localStorage.getItem(key);
    const data = raw === null ? {} : JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        (data.userId !== undefined && data.userId !== userId)) throw new Error('Histórico inválido');
    const savedBrokerages = storedArray(data.brokerages === undefined ? [] : data.brokerages) as Brokerage[];
    if (!savedBrokerages.every(b => b && typeof b.id === 'string' && Number.isFinite(b.initialBalance))) {
        throw new Error('Corretoras inválidas');
    }
    const brokerages = savedBrokerages.length ? savedBrokerages : [defaultBrokerage];
    const records = readRecords(data.records === undefined ? [] : data.records);
    const goals = storedArray(data.goals === undefined ? [] : data.goals) as Goal[];
    if (!goals.every(goal => goal && typeof goal.id === 'string' && typeof goal.brokerageId === 'string')) {
        throw new Error('Metas inválidas');
    }
    const legacyTrash = data.trash === undefined ? localStorage.getItem(`trash_${userId}`) : null;
    const trash = readRecords(data.trash === undefined ? JSON.parse(legacyTrash ?? '[]') : data.trash);
    return { userId, brokerages, records: recalibrateAll(records, brokerages), goals, trash };
}

export function useJournal(userId: number) {
    const key = `app_data_v2_${userId}`;
    const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
    const [journal, setJournal] = useState<Journal | null>(() => {
        try { return readJournal(key, userId); }
        catch { return null; }
    });
    useEffect(() => {
        const sync = (event: StorageEvent) => {
            if (event.storageArea !== localStorage || (event.key !== key && event.key !== null)) return;
            try { setJournal(readJournal(key, userId)); }
            catch { setStatus('error'); }
        };
        window.addEventListener('storage', sync);
        return () => window.removeEventListener('storage', sync);
    }, [key, userId]);
    useEffect(() => {
        if (status !== 'saved') return;
        const timer = window.setTimeout(() => setStatus('idle'), 2000);
        return () => window.clearTimeout(timer);
    }, [status]);

    async function write(change: (current: Journal) => Journal) {
        const commit = () => {
            const current = readJournal(key, userId);
            const next = change(current);
            localStorage.setItem(key, JSON.stringify(next));
            setJournal(next);
        };
        setStatus('saving');
        try {
            if (navigator.locks) await navigator.locks.request(key, commit);
            else commit();
            setStatus('saved');
            return true;
        } catch (error) {
            setStatus('error');
            toast.error(error instanceof JournalError ? error.message : 'Não foi possível salvar o histórico local.');
            return false;
        }
    }

    const setBrokerages = (update: Update<Brokerage[]>) => write(current => {
        const brokerages = typeof update === 'function' ? update(current.brokerages) : update;
        if (!brokerages.length) throw new JournalError('Mantenha ao menos uma corretora.');
        return { ...current, brokerages, records: recalibrateAll(current.records, brokerages) };
    });
    const setGoals = (update: Update<Goal[]>) => write(current => ({
        ...current, goals: typeof update === 'function' ? update(current.goals) : update
    }));
    return {
        journal, status, write, setBrokerages, setGoals,
        save: () => write(current => current),
        reset: () => write(current => ({ ...current, records: [], trash: mergeRecords(current.records, current.trash) })),
        restore: () => write(current => ({
            ...current, trash: [],
            records: recalibrateAll(mergeRecords(current.records, current.trash), current.brokerages)
        }))
    };
}

export class JournalError extends Error {}
