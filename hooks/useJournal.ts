import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import type { Brokerage, Goal, User } from '../types.ts';
import type { Journal, JournalState, LegacySource } from '../services/journal.ts';
import { mergeRecords, recalibrateAll } from '../services/ledger';
import { postAPI } from '../services/clientAPI';

type Update<T> = (previous: T) => T;
export class JournalError extends Error {}

function localSource(legacyId: number): LegacySource {
    return { data: localStorage.getItem(`app_data_v2_${legacyId}`), trash: localStorage.getItem(`trash_${legacyId}`) };
}

export function downloadLegacyBackup(legacyId: number) {
    try {
        const source = localSource(legacyId);
        if (source.data === null && source.trash === null) return;
        const blob = new Blob([JSON.stringify({ legacyLocalId: legacyId, ...source }, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `daytrade-backup-local-${legacyId}.json`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
        toast.error('Não foi possível ler o backup local neste navegador.');
    }
}

async function journalResponse(response: Response, userId: number): Promise<JournalState> {
    if (response.status === 401) window.dispatchEvent(new Event('daytrade:session-expired'));
    const data = await response.json().catch(() => null);
    if ((!response.ok && response.status !== 409) || data?.journal?.userId !== userId) {
        throw new JournalError(data?.error || 'Não foi possível acessar o histórico.');
    }
    return data;
}

export function useJournal({ id, legacyLocalId }: User) {
    const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
    const [journal, setJournal] = useState<Journal | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const state = useRef<JournalState | null>(null);
    const lifecycle = useRef<AbortController | null>(null);
    const queue = useRef<Promise<unknown>>(Promise.resolve());

    useEffect(() => {
        const controller = new AbortController();
        lifecycle.current = controller;
        const { signal } = controller;
        async function load() {
            try {
                const source = legacyLocalId ? localSource(legacyLocalId) : null;
                const response = source && (source.data !== null || source.trash !== null)
                    ? await postAPI('journal-migrate', source, signal)
                    : await fetch('/api/journal', { signal });
                if (signal.aborted) return;
                const saved = await journalResponse(response, id);
                if (signal.aborted) return;
                state.current = saved;
                setJournal(saved.journal);
            } catch (error) {
                if (!signal.aborted) setLoadError(error instanceof JournalError ? error.message : 'Não foi possível abrir o histórico.');
            }
        }
        void load();
        return () => controller.abort();
    }, [id, legacyLocalId, attempt]);

    useEffect(() => {
        if (status !== 'saved') return;
        const timer = window.setTimeout(() => setStatus('idle'), 2000);
        return () => window.clearTimeout(timer);
    }, [status]);

    function write(change: (current: Journal) => Journal) {
        const signal = lifecycle.current?.signal;
        const pending = queue.current.then(async () => {
            if (!signal || signal.aborted || !state.current) return false;
            setStatus('saving');
            try {
                for (let retry = 0; retry < 3; retry++) {
                    const { revision, journal: current } = state.current;
                    const response = await postAPI('journal', { revision, journal: change(current) }, signal);
                    if (signal.aborted) return false;
                    const saved = await journalResponse(response, id);
                    if (signal.aborted) return false;
                    state.current = saved;
                    setJournal(saved.journal);
                    if (response.ok) {
                        setStatus('saved');
                        return true;
                    }
                }
                throw new JournalError('O histórico mudou em outra sessão. Tente novamente.');
            } catch (error) {
                if (!signal.aborted) {
                    setStatus('error');
                    toast.error(error instanceof JournalError ? error.message : 'Não foi possível salvar o histórico.');
                }
                return false;
            }
        });
        queue.current = pending;
        return pending;
    }

    const setBrokerages = (update: Update<Brokerage[]>) => write(current => {
        const brokerages = update(current.brokerages);
        if (!brokerages.length) throw new JournalError('Mantenha ao menos uma corretora.');
        return { ...current, brokerages, records: recalibrateAll(current.records, brokerages) };
    });
    const setGoals = (update: Update<Goal[]>) => write(current => ({ ...current, goals: update(current.goals) }));
    return {
        journal, status, loadError, write, setBrokerages, setGoals,
        reload: () => { setLoadError(null); setAttempt(previous => previous + 1); },
        save: () => write(current => current),
        reset: () => write(current => ({ ...current, records: [], trash: mergeRecords(current.records, current.trash) })),
        restore: () => write(current => ({
            ...current, trash: [],
            records: recalibrateAll(mergeRecords(current.records, current.trash), current.brokerages)
        }))
    };
}
