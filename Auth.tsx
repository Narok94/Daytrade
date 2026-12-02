import React, { useState, useCallback, useEffect } from 'react';
import App from './App';
import Login from './components/Login';
import toast from 'react-hot-toast';
import type { User } from './types';
import { postAPI } from './services/clientAPI';

const Auth: React.FC = () => {
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    const [authError, setAuthError] = useState('');

    useEffect(() => {
        const controller = new AbortController();
        fetch('/api/session', { signal: controller.signal }).then(async response => {
            if (response.ok) setCurrentUser(await response.json());
            else if (response.status !== 401) throw new Error('Sessão indisponível');
        }).catch(() => {
            if (!controller.signal.aborted) setAuthError('Servidor de autenticação indisponível.');
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, []);

    useEffect(() => {
        const expired = () => {
            setCurrentUser(null);
            setAuthError('Sua sessão expirou. Entre novamente.');
        };
        window.addEventListener('daytrade:session-expired', expired);
        return () => window.removeEventListener('daytrade:session-expired', expired);
    }, []);

    const handleLogin = useCallback(async (username: string, password: string, rememberMe = false) => {
        setAuthError('');
        try {
            const response = await postAPI('login', { username, password, rememberMe });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);
            setCurrentUser(data);
            return true;
        } catch (error) {
            setAuthError(error instanceof Error && error.message ? error.message : 'Erro ao tentar logar.');
            return false;
        }
    }, []);

    const handleRegister = useCallback(async (username: string, password: string, keyword: string) => {
        try {
            const response = await postAPI('register', { username, password, keyword });
            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error);
            }
            return await handleLogin(username, password);
        } catch (error) {
            setAuthError(error instanceof Error && error.message ? error.message : 'Não foi possível criar a conta.');
            return false;
        }
    }, [handleLogin]);

    const handleLogout = useCallback(async () => {
        try {
            const response = await postAPI('logout');
            if (!response.ok) throw new Error('Logout indisponível');
            setCurrentUser(null);
        } catch {
            toast.error('Não foi possível encerrar a sessão.');
        }
    }, []);

    if (loading) return <div className="h-screen flex items-center justify-center bg-charcoal"><div className="w-10 h-10 border-4 border-electric border-t-transparent rounded-full animate-spin" /></div>;
    if (!currentUser) return <Login onLogin={handleLogin} onRegister={handleRegister} error={authError} setError={setAuthError} />;
    return <App key={currentUser.id} user={currentUser} onLogout={handleLogout} />;
};

export default Auth;
