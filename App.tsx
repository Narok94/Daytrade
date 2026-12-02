
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Brokerage, DailyRecord, TransactionRecord, AppRecord, Trade, User, Goal, AIAnalysisResult } from './types';
import { downloadLegacyBackup, JournalError, useJournal } from './hooks/useJournal';
import { balanceThrough, compareRecords, recalibrateHistory, recordBalance, recordDate, roundMoney, tradeProfit } from './services/ledger';
import { postAPI } from './services/clientAPI';
import { fetchUSDBRLRate } from './services/currencyService';
import { 
    SettingsIcon, 
    LogoutIcon, LayoutGridIcon, PieChartIcon, 
    TrendingUpIcon, ListBulletIcon, TargetIcon, 
    CalculatorIcon, SunIcon, MoonIcon, MenuIcon, ArrowPathIcon, 
    InformationCircleIcon, TrophyIcon, 
    ChartBarIcon, CheckIcon, DocumentTextIcon,
    PlusIcon, TrashIcon, CpuChipIcon, TrendingDownIcon,
    ChevronLeftIcon, ChevronRightIcon, PhotoIcon,
    SparklesIcon, CheckCircleIcon, XMarkIcon, ArrowUpIcon, ArrowDownIcon,
    ExclamationTriangleIcon, BoltIcon, ClockIcon, PlayIcon, CameraIcon,
    ChevronDownIcon, UsersIcon, PauseIcon, KeyIcon, FunnelIcon, ArrowDownTrayIcon,
    EyeIcon, EyeSlashIcon, CalendarIcon, ShieldCheckIcon
} from './components/icons';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { motion } from 'motion/react';
import CountUp from 'react-countup';
import toast, { Toaster } from 'react-hot-toast';

// --- Helper Functions ---
const formatMoney = (val: number) => val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const compressImage = (dataUrl: string): Promise<string> => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
        const scale = Math.min(1, 1000 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8).split(',')[1]);
    };
    image.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    image.src = dataUrl;
});

const getLocalDateString = (date: Date = new Date()) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getLocalMonthString = (date: Date = new Date()) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
};

const readPreference = (key: string, fallback: boolean) => {
    try {
        const value = localStorage.getItem(key);
        return value === 'true' ? true : value === 'false' ? false : fallback;
    } catch {
        return fallback;
    }
};

const useThemeClasses = (isDarkMode: boolean) => {
    return useMemo(() => ({
        bg: isDarkMode ? 'bg-charcoal' : 'bg-zinc-100',
        text: isDarkMode ? 'text-slate-50' : 'text-zinc-900',
        textMuted: isDarkMode ? 'text-slate-500' : 'text-zinc-500',
        card: isDarkMode ? 'bg-card/40 backdrop-blur-xl border border-white/5 shadow-[0_10px_40px_rgba(0,0,0,0.4)]' : 'bg-white border-zinc-200 shadow-sm',
        input: isDarkMode ? 'bg-white/5 border-white/10 text-white placeholder-slate-600 focus:border-electric/50 focus:ring-1 focus:ring-electric/50' : 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400',
        border: isDarkMode ? 'border-white/5' : 'border-zinc-200',
        sidebar: isDarkMode ? 'bg-charcoal border-r border-white/5' : 'bg-zinc-50 border-r border-zinc-200',
        header: isDarkMode ? 'bg-charcoal/80 backdrop-blur-md border-b border-white/5' : 'bg-zinc-50/80 backdrop-blur-md',
        navActive: isDarkMode ? 'bg-electric/10 text-gold border-r-2 border-gold' : 'bg-indigo-50 text-indigo-600',
        navInactive: isDarkMode ? 'text-slate-500 hover:text-electric hover:bg-white/5' : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/50',
        accentSuccess: 'text-[#00ff88] drop-shadow-[0_0_8px_rgba(0,255,136,0.3)]',
        accentError: 'text-[#ff4444] drop-shadow-[0_0_8px_rgba(255,68,68,0.3)]',
        accentAction: 'bg-electric hover:brightness-110 text-charcoal shadow-[0_0_20px_rgba(0,209,255,0.3)]',
    }), [isDarkMode]);
};

// --- Components ---
const GlassCard: React.FC<{ children: React.ReactNode; className?: string; theme: any }> = ({ children, className = '', theme }) => (
    <div className={`p-6 lg:p-8 rounded-2xl border border-white/10 backdrop-blur-xl ${theme.card} ${className}`}>
        {children}
    </div>
);

const SectionTitle: React.FC<{ title: string; subtitle?: string; icon?: any; theme: any }> = ({ title, subtitle, icon: Icon, theme }) => (
    <div className="mb-6">
        <div className="flex items-center gap-3 mb-1">
            {Icon && <Icon className="w-5 h-5 text-gold" />}
            <h3 className={`text-xs font-black uppercase tracking-[0.3em] text-gold font-display`}>{title}</h3>
        </div>
        {subtitle && <p className={`text-[10px] font-bold uppercase tracking-widest opacity-60 ${theme.textMuted}`}>{subtitle}</p>}
    </div>
);

const ActionButton: React.FC<{ 
    children: React.ReactNode; 
    onClick?: () => void; 
    className?: string; 
    variant?: 'primary' | 'success' | 'danger' | 'ghost';
    disabled?: boolean;
    icon?: any;
}> = ({ children, onClick, className = '', variant = 'primary', disabled, icon: Icon }) => {
    const variants = {
        primary: 'bg-electric text-charcoal shadow-[0_5px_15px_rgba(0,209,255,0.2)] hover:brightness-110',
        success: 'bg-[#00ff88] text-[#0b0c10] shadow-[0_5px_15px_rgba(0,255,136,0.2)] hover:brightness-110',
        danger: 'bg-[#ff4444] text-white shadow-[0_5px_15px_rgba(255,68,68,0.2)] hover:brightness-110',
        ghost: 'bg-white/5 text-slate-400 hover:bg-white/10 border border-white/5'
    };

    return (
        <button 
            onClick={onClick}
            disabled={disabled}
            className={`
                flex items-center justify-center gap-2 px-6 py-4 rounded-xl font-black text-[10px] uppercase tracking-[0.2em]
                transition-all duration-300 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed
                ${variants[variant]} ${className}
            `}
        >
            {Icon && <Icon className="w-4 h-4" />}
            {children}
        </button>
    );
};

// --- AI Analysis Panel (Advanced Analysis v4 - Pro Edition) ---
const AIAnalysisPanel: React.FC<any> = ({ theme, isDarkMode, records, selectedDate, activeBrokerage }) => {
    const [selectedImage, setSelectedImage] = useState<string | null>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [analysisResult, setAnalysisResult] = useState<AIAnalysisResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [showDetailed, setShowDetailed] = useState(false);
    const [progress, setProgress] = useState({
        upload: 0,
        data: 0,
        patterns: 0,
        result: 0
    });

    const dateStr = getLocalDateString(selectedDate);
    const dailyRecord = records.find((r: any) => r.recordType === 'day' && r.brokerageId === activeBrokerage?.id && r.id === dateStr);
    const trades = dailyRecord?.trades || [];
    const netProfit = dailyRecord?.netProfitUSD || 0;

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                setSelectedImage(reader.result as string);
                setAnalysisResult(null);
                setError(null);
                setProgress({ upload: 0, data: 0, patterns: 0, result: 0 });
            };
            reader.readAsDataURL(file);
        }
    };

    const analysisInProgress = useRef(false);
    const [countdown, setCountdown] = useState<number | null>(null);

    const runAIAnalysis = async () => {
        if (!selectedImage || analysisInProgress.current) return;
        analysisInProgress.current = true;
        setIsAnalyzing(true);
        setError(null);
        setShowDetailed(false);
        setProgress({ upload: 0, data: 0, patterns: 0, result: 0 });
        const progressTimers = [
            window.setTimeout(() => setProgress({ upload: 100, data: 65, patterns: 0, result: 0 }), 800),
            window.setTimeout(() => setProgress({ upload: 100, data: 100, patterns: 45, result: 0 }), 2000),
            window.setTimeout(() => setProgress({ upload: 100, data: 100, patterns: 100, result: 80 }), 3500)
        ];
        try {
            const image = await compressImage(selectedImage);
            const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
            const response = await postAPI('analyze', { image, time });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Erro na análise. Tente novamente.');
            result.entryTime = new Date(result.entryAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            setCountdown(Math.max(0, Math.ceil((result.entryAt - Date.now()) / 1000)));
            setAnalysisResult(result);
        } catch (error) {
            setError(error instanceof Error && error.message ? error.message : 'Erro na análise. Tente novamente.');
        } finally {
            progressTimers.forEach(timer => window.clearTimeout(timer));
            analysisInProgress.current = false;
            setIsAnalyzing(false);
        }
    };

    useEffect(() => {
        if (!analysisResult) return;
        const updateCountdown = () => setCountdown(Math.max(0, Math.ceil((analysisResult.entryAt - Date.now()) / 1000)));
        updateCountdown();
        const timer = window.setInterval(() => {
            updateCountdown();
            if (Date.now() >= analysisResult.entryAt) window.clearInterval(timer);
        }, 1000);
        document.addEventListener('visibilitychange', updateCountdown);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', updateCountdown);
        };
    }, [analysisResult]);

    if (isAnalyzing) {
        return (
            <div className="p-4 md:p-8 max-w-2xl mx-auto space-y-8">
                <GlassCard theme={theme} className="animate-pulse">
                    <div className="flex justify-center -mt-8 mb-6">
                        <div className="relative w-28 h-28 flex items-center justify-center">
                            {/* Organic Aura */}
                            <motion.div 
                                animate={{ scale: [1, 1.2, 1], opacity: [0.1, 0.2, 0.1] }}
                                transition={{ duration: 4, repeat: Infinity }}
                                className="absolute inset-0 bg-electric rounded-full blur-[40px]"
                            />
                            <motion.div 
                                animate={{ scale: [1, 1.1, 1], rotate: [0, 5, -5, 0] }}
                                transition={{ duration: 4, repeat: Infinity }}
                                className="relative z-10"
                            >
                                <img 
                                    src="/logo-odin.png" 
                                    className="w-24 h-24 filter brightness-110 drop-shadow-[0_0_30px_rgba(251,191,36,0.3)]" 
                                    alt="Olho de Odin" 
                                    referrerPolicy="no-referrer" 
                                />
                            </motion.div>
                        </div>
                    </div>
                    <SectionTitle title="Olho de Odin" subtitle="Visão Neural Ativa" icon={SparklesIcon} theme={theme} />
                    <div className="space-y-6">
                        <div className="flex items-center justify-between p-4 rounded-xl bg-white/5 border border-white/10">
                            <span className="text-xs font-black text-slate-500 uppercase tracking-widest">Status do Motor</span>
                            <span className="text-xs font-black text-electric uppercase tracking-[0.2em] animate-pulse">Processando...</span>
                        </div>
                        <div className="space-y-4">
                            {[
                                { label: 'Sintonizando Frequência Rúnica', val: progress.upload },
                                { label: 'Invocando Sabedoria de Ansuz', val: progress.data },
                                { label: 'Traçando Caminho de Sowilo', val: progress.patterns },
                                { label: 'Decifrando Padrões de Asgard', val: progress.result > 0 ? Math.min(progress.result, 90) : 0 },
                                { label: 'Manifestando Visão do Olho de Odin', val: progress.result === 100 ? 100 : 0 }
                            ].map((p, i) => (
                                <div key={i} className="space-y-2">
                                    <div className="flex justify-between text-[8px] font-black uppercase tracking-[0.2em] text-gold">
                                        <span>{p.label}</span>
                                        <span>{p.val}%</span>
                                    </div>
                                    <div className="h-1 bg-white/5 rounded-full overflow-hidden border border-white/5">
                                        <div className="h-full bg-electric transition-all duration-500 shadow-[0_0_15px_rgba(0,243,255,0.5)]" style={{ width: `${p.val}%` }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </GlassCard>
            </div>
        );
    }

    if (analysisResult) {
        return (
            <div className="p-4 md:p-8 max-w-2xl mx-auto space-y-8">
                <GlassCard theme={theme} className="animate-in slide-in-from-bottom-4 duration-500">
                    <div className="flex items-center justify-between mb-6">
                        <SectionTitle title="Resultado da Análise" subtitle="Recomendações técnicas" icon={CheckCircleIcon} theme={theme} />
                        <button onClick={() => setAnalysisResult(null)} className="p-2 bg-white/5 hover:bg-white/10 rounded-xl text-slate-400 hover:text-white transition-all active:scale-90">
                            <XMarkIcon className="w-5 h-5" />
                        </button>
                    </div>

                    <div className="space-y-8">
                        <div className="p-8 rounded-2xl bg-electric/5 border border-electric/20 text-center relative overflow-hidden">
                            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-electric/40 to-transparent animate-pulse" />
                            <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] mb-4">Recomendação</p>
                            <h3 className={`text-7xl font-black tracking-tighter mb-2 ${
                                countdown === 0 ? 'text-slate-400' : analysisResult.recommendation === 'CALL' ? 'text-electric drop-shadow-[0_0_15px_rgba(0,243,255,0.5)]' :
                                analysisResult.recommendation === 'PUT' ? 'text-[#ff4444] drop-shadow-[0_0_15px_rgba(255,68,68,0.5)]' : 'text-slate-400'
                            }`}>
                                {countdown === 0 ? 'EXPIRADO' : analysisResult.recommendation === 'CALL' ? 'COMPRA' : analysisResult.recommendation === 'PUT' ? 'VENDA' : 'AGUARDAR'}
                            </h3>
                            <div className="flex items-center justify-center gap-2">
                                <span className="text-xs font-black uppercase text-white tracking-[0.2em]">{analysisResult.asset}</span>
                                <div className="w-1.5 h-1.5 bg-electric rounded-full animate-pulse" />
                                <span className="text-[10px] font-black uppercase text-slate-500 tracking-[0.2em]">{analysisResult.timeframe}</span>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="p-6 rounded-none bg-white/5 border border-white/10 text-center font-display">
                                <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] mb-2">Horário de Entrada</p>
                                <p className="text-4xl font-black text-white tracking-widest">{analysisResult.entryTime}</p>
                                {countdown !== null && countdown > 0 && (
                                    <p className="text-[10px] font-black text-electric animate-pulse mt-2 uppercase tracking-[0.2em]">Entre em: {countdown}s</p>
                                )}
                            </div>
                            <div className="p-6 rounded-none bg-white/5 border border-white/10 text-center font-display">
                                <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] mb-2">Confiança</p>
                                <p className="text-4xl font-black text-[#00ff88]">{analysisResult.confidence}%</p>
                                <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden mt-3 border border-white/5">
                                    <div className="h-full bg-[#00ff88]" style={{ width: `${analysisResult.confidence}%` }} />
                                </div>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <button 
                                onClick={() => setShowDetailed(!showDetailed)}
                                className="w-full p-5 bg-white/5 border border-white/10 rounded-xl flex items-center justify-between hover:bg-white/10 transition-all active:scale-[0.98]"
                            >
                                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Logs Técnicos</span>
                                <ChevronDownIcon className={`w-5 h-5 text-slate-500 transition-transform duration-300 ${showDetailed ? 'rotate-180' : ''}`} />
                            </button>
                            {showDetailed && (
                                <div className="p-6 bg-white/5 rounded-xl text-xs text-slate-400 leading-relaxed font-black uppercase tracking-widest border border-white/10 animate-in slide-in-from-top-2 duration-300">
                                    <div className="flex gap-2 mb-3">
                                        <span className="text-electric font-black tracking-[0.2em]">[IA_CORE]</span>
                                        <span className="text-slate-300">Analisando padrões de price action...</span>
                                    </div>
                                    <p className="italic opacity-80">{analysisResult.reasoning}</p>
                                </div>
                            )}
                        </div>

                        <ActionButton variant="primary" className="w-full h-16" onClick={() => { setAnalysisResult(null); setSelectedImage(null); }} icon={ArrowPathIcon}>
                            Nova Análise
                        </ActionButton>
                    </div>
                </GlassCard>
            </div>
        );
    }

    return (
        <div className="p-4 md:p-8 max-w-2xl mx-auto space-y-8">
            <GlassCard theme={theme} className="animate-in fade-in duration-500">
                <SectionTitle title="Análise IA" subtitle="Envie um print do seu gráfico" icon={SparklesIcon} theme={theme} />
                
                {!selectedImage ? (
                    <div className="space-y-8">
                        <div className="flex flex-col items-center justify-center border-2 border-dashed border-white/10 rounded-2xl p-12 bg-white/5 backdrop-blur-md space-y-10 relative overflow-hidden group">
                            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-electric/40 to-transparent animate-pulse" />
                            
                            <div className="w-28 h-28 rounded-2xl bg-electric/5 border border-electric/20 flex items-center justify-center text-electric shadow-[0_0_50px_rgba(0,243,255,0.1)] group-hover:scale-110 transition-transform duration-500">
                                <PhotoIcon className="w-14 h-14" />
                            </div>
                            
                            <div className="text-center space-y-4">
                                <h3 className="text-4xl font-black uppercase tracking-tighter text-white font-display">Análise IA<span className="text-electric">.</span></h3>
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-[0.2em]">Envie um print do seu gráfico para análise</p>
                            </div>
                            
                            <div className="w-full grid grid-cols-2 gap-4">
                                <label className="py-6 bg-electric hover:brightness-110 text-charcoal rounded-xl flex flex-col items-center justify-center gap-3 font-black text-[10px] uppercase tracking-widest cursor-pointer transition-all shadow-xl active:scale-95">
                                    <CameraIcon className="w-7 h-7" /> Câmera
                                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleImageUpload} />
                                </label>
                                <label className="py-6 bg-white/5 hover:bg-white/10 text-white rounded-xl flex flex-col items-center justify-center gap-3 font-black text-[10px] uppercase tracking-widest cursor-pointer transition-all border border-white/10 active:scale-95">
                                    <PhotoIcon className="w-7 h-7" /> Galeria
                                    <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                                </label>
                            </div>
                        </div>

                        <div className="p-6 rounded-xl bg-white/5 border border-white/10 flex items-start gap-4">
                            <div className="w-10 h-10 rounded-lg bg-electric/10 flex items-center justify-center text-electric shrink-0 border border-electric/20">
                                <InformationCircleIcon className="w-6 h-6" />
                            </div>
                            <p className="text-[10px] text-slate-400 leading-relaxed uppercase tracking-widest font-black">
                                Para melhores resultados, certifique-se de que o gráfico mostre claramente o preço, o timer da vela e pelo menos 30-50 períodos de histórico.
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-8">
                        <div className="relative aspect-video rounded-2xl overflow-hidden border border-electric/30 bg-white/5 shadow-2xl group">
                            <img src={selectedImage} alt="Preview" className="w-full h-full object-contain" />
                            <div className="absolute inset-0 bg-gradient-to-t from-charcoal/80 to-transparent pointer-events-none" />
                            <button onClick={() => setSelectedImage(null)} className="absolute top-4 right-4 p-3 bg-black/50 backdrop-blur-md rounded-xl text-white hover:bg-red-500 transition-all active:scale-90">
                                <XMarkIcon className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="flex flex-col gap-4">
                            <ActionButton variant="primary" className="w-full h-16" onClick={runAIAnalysis} icon={SparklesIcon}>
                                Iniciar Análise Neural
                            </ActionButton>
                            <ActionButton variant="ghost" className="w-full h-16" onClick={() => setSelectedImage(null)} icon={ArrowPathIcon}>
                                Trocar Imagem
                            </ActionButton>
                        </div>
                    </div>
                )}
            </GlassCard>
        </div>
    );
};


// --- App Root Logic ---
const App: React.FC<{ user: User; onLogout: () => void }> = ({ user, onLogout }) => {
    const [activeTab, setActiveTab] = useState<string>('dashboard');
    const [isDarkMode, setIsDarkMode] = useState(() => readPreference('hrk_isDarkMode', true));
    const [isPrivacyMode, setIsPrivacyMode] = useState(() => readPreference('hrk_isPrivacyMode', false));

    useEffect(() => {
        try {
            localStorage.setItem('hrk_isDarkMode', JSON.stringify(isDarkMode));
            localStorage.setItem('hrk_isPrivacyMode', JSON.stringify(isPrivacyMode));
        } catch { /* Preferências opcionais. */ }
    }, [isDarkMode, isPrivacyMode]);

    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const { journal, status: savingStatus, loadError, reload, write, setBrokerages, setGoals, save: saveData, reset, restore } = useJournal(user);
    const [activeBrokerageId, setActiveBrokerageId] = useState<string | null>(null);
    const [customEntryValue, setCustomEntryValue] = useState('');
    const [customPayout, setCustomPayout] = useState('');
    const [selectedDate, setSelectedDate] = useState(new Date());

    const activeBrokerage = journal?.brokerages.find(b => b.id === activeBrokerageId) ?? journal?.brokerages[0];
    useEffect(() => {
        setCustomEntryValue(String(activeBrokerage?.entryValue ?? ''));
    }, [activeBrokerage?.id, activeBrokerage?.entryValue, selectedDate]);
    useEffect(() => {
        setCustomPayout(String(activeBrokerage?.payoutPercentage ?? ''));
    }, [activeBrokerage?.id, activeBrokerage?.payoutPercentage]);

    const theme = useThemeClasses(isDarkMode);
    if (!journal || !activeBrokerage) {
        if (!loadError) return <div className={`h-screen flex items-center justify-center ${theme.bg}`} role="status" aria-label="Carregando histórico">
            <div className="w-10 h-10 border-4 border-electric border-t-transparent rounded-full animate-spin" />
        </div>;
        return <div className={`h-screen p-8 ${theme.bg} ${theme.text}`} role="alert">
            <p>{loadError}</p>
            <div className="mt-4 flex flex-wrap gap-4">
                <button className="underline" onClick={reload}>Tentar novamente</button>
                {user.legacyLocalId && <button className="underline" onClick={() => downloadLegacyBackup(user.legacyLocalId!)}>Baixar backup local</button>}
                <button className="underline" onClick={onLogout}>Sair</button>
            </div>
        </div>;
    }

    const { records, trash, goals, brokerages } = journal;
    const dateStr = getLocalDateString(selectedDate);
    const brokerageRecords = records.filter(record => record.brokerageId === activeBrokerage.id);
    const dailyRecord = brokerageRecords.find((record): record is DailyRecord => record.recordType === 'day' && record.id === dateStr);
    const dayTransactions = brokerageRecords.filter((record): record is TransactionRecord =>
        record.recordType !== 'day' && record.date === dateStr).sort(compareRecords);
    const startBalDashboard = balanceThrough(brokerageRecords, activeBrokerage, dateStr, false);
    const currentBalanceForDashboard = balanceThrough(brokerageRecords, activeBrokerage, dateStr);
    const brokerageBalances = brokerages.map(brokerage => ({
        name: brokerage.name, balance: balanceThrough(records, brokerage, '9999-12-31'), currency: brokerage.currency
    }));

    const updateBrokerageSetting = (id: string, field: keyof Brokerage, value: Brokerage[keyof Brokerage]) =>
        setBrokerages(previous => previous.map(b => b.id === id ? { ...b, [field]: value } : b));

    const addRecord = (result: Trade['result'], quantity: number, mode: Brokerage['entryMode'], entry: number, payout: number, isSoros: boolean) =>
        write(current => {
            const brokerage = current.brokerages.find(b => b.id === activeBrokerage.id);
            if (!brokerage) throw new JournalError('Corretora indisponível.');
            if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000 ||
                !Number.isFinite(payout) || payout < 0 || payout > 100) {
                throw new JournalError('Informe uma quantidade entre 1 e 1.000 e um payout entre 0 e 100%.');
            }

            const daily = current.records.find((record): record is DailyRecord =>
                record.recordType === 'day' && record.brokerageId === brokerage.id && record.id === dateStr);
            const wins = daily?.winCount ?? 0;
            const losses = daily?.lossCount ?? 0;
            if ((brokerage.stopGainTrades > 0 && (wins >= brokerage.stopGainTrades || wins + (result === 'win' ? quantity : 0) > brokerage.stopGainTrades)) ||
                (brokerage.stopLossTrades > 0 && (losses >= brokerage.stopLossTrades || losses + (result === 'loss' ? quantity : 0) > brokerage.stopLossTrades))) {
                throw new JournalError('O lote excede o limite diário de operações da corretora.');
            }
            const balance = balanceThrough(current.records, brokerage, dateStr);
            const entryValue = roundMoney(mode === 'fixed' || isSoros ? entry : balance * entry / 100);
            if (!Number.isFinite(entryValue) || entryValue <= 0 || !Number.isFinite(entryValue * quantity)) {
                throw new JournalError('O valor da entrada deve ser maior que zero.');
            }
            const timestamp = Date.now();
            const newTrades = Array.from({ length: quantity }, (): Trade => ({
                id: crypto.randomUUID(), result, entryValue, payoutPercentage: payout, timestamp, isSoros
            }));
            const updated: DailyRecord = daily ? { ...daily, trades: [...daily.trades, ...newTrades] } : {
                recordType: 'day', brokerageId: brokerage.id, id: dateStr, date: dateStr, trades: newTrades,
                startBalanceUSD: 0, winCount: 0, lossCount: 0, netProfitUSD: 0, endBalanceUSD: 0
            };
            const next = daily ? current.records.map(record => record === daily ? updated : record) : [...current.records, updated];
            return { ...current, records: recalibrateHistory(next, brokerage) };
        });

    const deleteTrade = (id: string, dateId: string) => write(current => {
        const brokerage = current.brokerages.find(b => b.id === activeBrokerage.id);
        if (!brokerage) throw new JournalError('Corretora indisponível.');
        const next = current.records.map(record => record.recordType === 'day' && record.id === dateId && record.brokerageId === brokerage.id
            ? { ...record, trades: record.trades.filter(trade => trade.id !== id) } : record);
        return { ...current, records: recalibrateHistory(next, brokerage) };
    });

    const addTransaction = (type: TransactionRecord['recordType'], amount: number, notes = '') => write(current => {
        const brokerage = current.brokerages.find(b => b.id === activeBrokerage.id);
        if (!brokerage) throw new JournalError('Corretora indisponível.');
        const value = roundMoney(amount);
        if (!Number.isFinite(value) || value <= 0) throw new JournalError('O valor da movimentação deve ser maior que zero.');
        const balance = balanceThrough(current.records, brokerage, dateStr);
        if (type === 'withdrawal' && value > balance) throw new JournalError('Saldo insuficiente na data selecionada.');
        if (type === 'deposit' && !Number.isFinite(balance + value)) throw new JournalError('Valor da movimentação inválido.');
        const transaction: TransactionRecord = {
            recordType: type, brokerageId: brokerage.id, id: crypto.randomUUID(), date: dateStr,
            displayDate: selectedDate.toLocaleDateString('pt-BR'), amountUSD: value, notes, timestamp: Date.now()
        };
        return { ...current, records: recalibrateHistory([...current.records, transaction], brokerage) };
    });

    const deleteTransaction = (id: string) => write(current => {
        const brokerage = current.brokerages.find(b => b.id === activeBrokerage.id);
        if (!brokerage) throw new JournalError('Corretora indisponível.');
        const next = current.records.filter(record => record.recordType === 'day' || record.brokerageId !== brokerage.id || record.id !== id);
        return { ...current, records: recalibrateHistory(next, brokerage) };
    });

    const handleReset = async () => {
        if (confirm('Mover o histórico de operações e movimentações para a Lixeira?') && await reset()) {
            toast.success('Histórico movido para a Lixeira.');
        }
    };

    const restoreTrash = async () => {
        if (await restore()) toast.success('Histórico restaurado com sucesso.');
    };

    // LÓGICA DE META DIÁRIA
    const currentMonthStr = getLocalMonthString();
    const dailyBrokerageRecords = records.filter((r): r is DailyRecord => r.recordType === 'day' && r.brokerageId === activeBrokerage?.id);
    
    const customGoal = goals.find(g => g.type === 'custom' && g.deadline && g.brokerageId === activeBrokerage?.id);
    const monthlyGoal = goals.find(g => g.type === 'monthly' && g.brokerageId === activeBrokerage?.id);
    
    let activeDailyGoal = 0;

    if (activeBrokerage?.dailyGoalValue && activeBrokerage.dailyGoalValue > 0) {
        if (activeBrokerage.dailyGoalMode === 'percentage') {
            activeDailyGoal = (startBalDashboard * (activeBrokerage.dailyGoalValue / 100));
        } else {
            activeDailyGoal = activeBrokerage.dailyGoalValue;
        }
    } else if (customGoal && customGoal.deadline) {
        const startStr = getLocalDateString(new Date(customGoal.createdAt));
        const currentProfit = dailyBrokerageRecords
            .filter((r: DailyRecord) => r.id >= startStr && r.id <= customGoal.deadline!)
            .reduce((acc: number, r: DailyRecord) => acc + r.netProfitUSD, 0);
        
        const remainingToTarget = customGoal.targetAmount - currentProfit;
        
        // Calculate remaining days
        const today = new Date();
        today.setHours(0,0,0,0);
        const deadlineDate = new Date(customGoal.deadline + 'T12:00:00');
        deadlineDate.setHours(0,0,0,0);
        
        const diffTime = deadlineDate.getTime() - today.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1; // +1 to include today
        
        const remainingDays = Math.max(1, diffDays);
        activeDailyGoal = Math.max(0, remainingToTarget) / remainingDays;
    } else if (monthlyGoal) {
        const monthRecords = dailyBrokerageRecords.filter((r: DailyRecord) => r.id.startsWith(currentMonthStr));
        const currentMonthProfit = monthRecords.reduce((acc, r) => acc + r.netProfitUSD, 0);
        const remainingToTarget = monthlyGoal.targetAmount - currentMonthProfit;
        const remainingDaysEstimate = Math.max(1, 22 - monthRecords.length); 
        activeDailyGoal = Math.max(0, remainingToTarget) / remainingDaysEstimate;
    } else {
        activeDailyGoal = (startBalDashboard * 0.03 || 1);
    }

    const currencySymbol = activeBrokerage?.currency === 'USD' ? '$' : 'R$';

    return (
        <div className={`flex h-screen overflow-hidden overflow-x-hidden ${theme.bg} ${theme.text}`}>
            <Toaster position="top-right" toastOptions={{ 
                style: { 
                    background: isDarkMode ? '#1e293b' : '#ffffff', 
                    color: isDarkMode ? '#f8fafc' : '#0f172a',
                    borderRadius: '16px',
                    border: `1px solid ${isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'}`,
                    fontSize: '12px',
                    fontWeight: 'bold'
                } 
            }} />
            <main className="flex-1 flex flex-col overflow-hidden">
                <header className={`flex-none flex flex-col border-b ${theme.border} ${theme.header} sticky top-0 z-50`}>
                    {/* Top Row */}
                    <div className="h-14 md:h-16 flex items-center justify-between px-4 md:px-8 border-b border-white/5">
                        <div className="flex min-w-0 flex-1 items-center gap-2 md:gap-6">
                            {/* Professionalized Logo */}
                            <div className="flex shrink-0 items-center gap-3">
                                <div className="relative group">
                                    <motion.div 
                                        animate={{ scale: [1, 1.2, 1], opacity: [0.2, 0.5, 0.2] }}
                                        transition={{ duration: 3, repeat: Infinity }}
                                        className="absolute inset-0 bg-purple-500 rounded-full blur-xl"
                                    />
                                    <div className="relative w-10 h-10 flex items-center justify-center">
                                        <img 
                                            src="/logo-odin.png" 
                                            className="w-full h-auto drop-shadow-[0_5px_15px_rgba(251,191,36,0.2)] filter brightness-110" 
                                            alt="" 
                                            referrerPolicy="no-referrer" 
                                        />
                                    </div>
                                </div>
                                <div className="relative overflow-hidden flex flex-col">
                                    <span className="text-xl md:text-2xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-br from-gold via-yellow-200 to-amber-600 font-display uppercase leading-none">
                                        ODIN<span className="text-electric">.</span>
                                    </span>
                                    <span className="text-[6px] md:text-[7px] font-black uppercase tracking-[0.4em] text-electric/80 mt-0.5 drop-shadow-[0_0_5px_rgba(0,243,255,0.5)]">
                                        Performance
                                    </span>
                                    <motion.div 
                                        initial={{ x: '-100%' }}
                                        animate={{ x: '200%' }}
                                        transition={{ duration: 2, repeat: Infinity, repeatDelay: 4 }}
                                        className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent skew-x-12"
                                    />
                                </div>
                            </div>

                            <div className="hidden lg:flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[7px] font-black uppercase tracking-[0.2em] text-gold">
                                <div className="w-1 h-1 rounded-full bg-electric animate-pulse" />
                                Market: Active
                            </div>
                            <SavingStatusIndicator status={savingStatus} />
                            
                            <div className="flex min-w-0 items-center gap-1 md:gap-2 ml-1 md:ml-4">
                                <select 
                                    aria-label="Corretora"
                                    value={activeBrokerageId || ''} 
                                    onChange={(e) => setActiveBrokerageId(e.target.value)}
                                    className={`min-w-0 max-w-full text-[8px] md:text-xs font-black uppercase tracking-widest bg-transparent border-none focus:ring-0 cursor-pointer truncate ${theme.text}`}
                                >
                                    {brokerages.map(b => (
                                        <option key={b.id} value={b.id} className={isDarkMode ? 'bg-slate-900' : 'bg-white'}>{b.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 md:gap-6">
                            <div className="hidden sm:flex max-w-[35vw] items-center gap-2 md:gap-4 overflow-x-auto no-scrollbar py-1">
                                {brokerageBalances.map((b, i) => (
                                    <div key={i} className={`flex flex-col items-end px-2 md:px-3 py-0.5 md:py-1 rounded-lg md:rounded-xl border shrink-0 ${isDarkMode ? 'bg-slate-900/40 border-slate-800/50' : 'bg-zinc-200/50 border-zinc-300/50'}`}>
                                        <span className="text-[5px] md:text-[7px] font-black uppercase opacity-40 leading-none">{b.name}</span>
                                        <span className={`text-[7px] md:text-xs font-bold leading-tight ${b.balance >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                                            {b.currency === 'USD' ? '$' : 'R$'} {formatMoney(b.balance)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                            
                            <div className="flex items-center gap-2 md:gap-3">
                                <button 
                                    onClick={() => setActiveTab('settings')}
                                    className={`relative group transition-all hover:scale-105 active:scale-95 ${activeTab === 'settings' ? 'ring-2 ring-electric ring-offset-2 ring-offset-charcoal' : ''}`}
                                    title="Configurações"
                                >
                                    <div className="w-7 h-7 md:w-9 md:h-9 rounded-xl bg-electric flex items-center justify-center text-charcoal font-black text-[8px] md:text-xs shadow-lg shadow-electric/20">
                                        {user.username.slice(0, 2).toUpperCase()}
                                    </div>
                                    {user.isAdmin && (
                                        <div className="absolute -top-1 -right-1 w-3 h-3 md:w-4 md:h-4 bg-gold rounded-full border border-charcoal flex items-center justify-center" title="Administrador">
                                            <SparklesIcon className="w-1.5 h-1.5 md:w-2 md:h-2 text-charcoal" />
                                        </div>
                                    )}
                                </button>
                                <button 
                                    onClick={onLogout}
                                    className="p-2 text-red-500 hover:bg-red-500/10 rounded-lg transition-all active:scale-95"
                                    title="Sair"
                                >
                                    <LogoutIcon className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                    </div>

            {/* Navigation Row - Hidden on small mobile, visible on tablet/desktop */}
                    <div className="hidden md:flex h-12 md:h-14 items-center justify-center-safe px-4 md:px-8 overflow-x-auto no-scrollbar gap-1 md:gap-2">
                        {[
                            { id: 'dashboard', label: 'Dashboard', icon: LayoutGridIcon },
                            { id: 'ai-analysis', label: 'Análise IA', icon: CpuChipIcon },
                            { id: 'compound', label: 'Juros Compostos', icon: ChartBarIcon },
                            { id: 'history', label: 'Histórico', icon: ListBulletIcon },
                            { id: 'soros', label: 'Calc Soros', icon: CalculatorIcon },
                            { id: 'goals', label: 'Metas', icon: TargetIcon },
                            { id: 'management-sheet', label: 'Planilha Gestão', icon: DocumentTextIcon },
                            ...(user.isAdmin ? [{ id: 'admin', label: 'Admin', icon: UsersIcon }] : [])
                        ].map((item) => {
                            const Icon = item.icon;
                            return (
                                <button 
                                    key={item.id}
                                    onClick={() => setActiveTab(item.id)}
                                    className={`flex items-center gap-2 px-3 md:px-6 py-2 rounded-xl font-black text-[8px] md:text-[10px] uppercase tracking-[0.2em] transition-all whitespace-nowrap active:scale-95 ${
                                        activeTab === item.id 
                                            ? 'bg-gold text-charcoal shadow-lg shadow-gold/20' 
                                            : 'text-slate-500 hover:text-slate-200 hover:bg-white/5'
                                    }`}
                                >
                                    <Icon className={`w-3.5 h-3.5 md:w-4 md:h-4 ${activeTab === item.id ? 'text-charcoal' : 'text-gold'}`} />
                                    {item.label}
                                </button>
                            );
                        })}
                    </div>
                </header>
                <div className="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar pb-20 md:pb-0">
                    {activeTab === 'dashboard' && (
                        <DashboardPanel 
                            activeBrokerage={activeBrokerage} 
                            updateBrokerageSetting={updateBrokerageSetting}
                            customEntryValue={customEntryValue} 
                            setCustomEntryValue={setCustomEntryValue} 
                            customPayout={customPayout} 
                            setCustomPayout={setCustomPayout} 
                            addRecord={addRecord} 
                            deleteTrade={deleteTrade} 
                            deleteTransaction={deleteTransaction}
                            selectedDateString={dateStr} 
                            setSelectedDate={setSelectedDate} 
                            dailyRecordForSelectedDay={dailyRecord} 
                            transactionsForSelectedDay={dayTransactions}
                            currentBalanceForDashboard={currentBalanceForDashboard}
                            isDarkMode={isDarkMode} 
                            isPrivacyMode={isPrivacyMode}
                            setIsPrivacyMode={setIsPrivacyMode}
                            dailyGoalTarget={activeDailyGoal} 
                            records={records}
                        />
                    )}
                    {activeTab === 'ai-analysis' && (
                        <AIAnalysisPanel 
                            theme={theme} 
                            isDarkMode={isDarkMode} 
                            records={records}
                            selectedDate={selectedDate}
                            activeBrokerage={activeBrokerage}
                        />
                    )}
                    {activeTab === 'compound' && <CompoundInterestPanel isDarkMode={isDarkMode} activeBrokerage={activeBrokerage} records={records} />}
                    {activeTab === 'history' && <HistoryPanel isDarkMode={isDarkMode} isPrivacyMode={isPrivacyMode} activeBrokerage={activeBrokerage} records={records} />}
                    {activeTab === 'soros' && <SorosCalculatorPanel theme={theme} activeBrokerage={activeBrokerage} />}
                    {activeTab === 'goals' && <GoalsPanel theme={theme} goals={goals} setGoals={setGoals} records={records} activeBrokerage={activeBrokerage} />}
                    {activeTab === 'management-sheet' && <ManagementSheetPanel theme={theme} activeBrokerage={activeBrokerage} records={records} selectedDate={selectedDate} setSelectedDate={setSelectedDate} isPrivacyMode={isPrivacyMode} />}
                    {activeTab === 'admin' && user.isAdmin && <AdminPanel theme={theme} />}
                {activeTab === 'settings' && (
                    <SettingsPanel 
                        theme={theme} 
                        brokerage={activeBrokerage} 
                        setBrokerages={setBrokerages} 
                        onReset={handleReset} 
                        trashCount={trash.length}
                        onRestore={restoreTrash}
                        onSave={saveData}
                        isDarkMode={isDarkMode}
                        setIsDarkMode={setIsDarkMode}
                        addTransaction={addTransaction}
                        selectedDateString={dateStr}
                        setSelectedDate={setSelectedDate}
                    />
                )}
                </div>

                {/* Mobile Bottom Navigation */}
                <div className={`md:hidden fixed bottom-0 left-0 right-0 h-16 border-t ${theme.border} ${theme.header} backdrop-blur-xl z-50 px-2 flex items-center justify-around shadow-[0_-10px_30px_rgba(0,0,0,0.3)]`}>
                    {[
                        { id: 'dashboard', icon: LayoutGridIcon, label: 'Dash' },
                        { id: 'ai-analysis', icon: CpuChipIcon, label: 'IA' },
                        { id: 'compound', icon: ChartBarIcon, label: 'Juros' },
                        { id: 'management-sheet', icon: DocumentTextIcon, label: 'Gestão' },
                        { id: 'goals', icon: TargetIcon, label: 'Metas' },
                        ...(user.isAdmin ? [{ id: 'admin', icon: UsersIcon, label: 'Admin' }] : [])
                    ].map((item) => {
                        const Icon = item.icon;
                        const isActive = activeTab === item.id;
                        return (
                            <button
                                key={item.id}
                                onClick={() => setActiveTab(item.id)}
                                className={`flex flex-col items-center justify-center gap-1 transition-all flex-1 h-full relative ${isActive ? 'text-electric' : 'text-slate-500'}`}
                            >
                                {isActive && (
                                    <motion.div 
                                        layoutId="activeTabGlow"
                                        className="absolute -top-[1px] w-8 h-[2px] bg-electric shadow-[0_0_10px_#00f3ff]" 
                                    />
                                )}
                                <Icon className={`w-5 h-5 ${isActive ? 'text-electric' : 'text-slate-500'}`} />
                                <span className={`text-[7.5px] font-black uppercase tracking-widest ${isActive ? 'text-electric' : 'text-slate-500'}`}>
                                    {item.label}
                                </span>
                            </button>
                        );
                    })}
                    <button
                        onClick={() => setActiveTab('settings')}
                        className={`flex flex-col items-center justify-center gap-1 transition-all flex-1 h-full relative ${activeTab === 'settings' ? 'text-electric' : 'text-slate-500'}`}
                    >
                        {activeTab === 'settings' && (
                            <motion.div layoutId="activeTabGlow" className="absolute -top-[1px] w-8 h-[2px] bg-electric shadow-[0_0_10px_#00f3ff]" />
                        )}
                        <div className={`w-5 h-5 rounded-[4px] border flex items-center justify-center font-black text-[7px] ${activeTab === 'settings' ? 'border-electric text-electric' : 'border-slate-500 text-slate-500'}`}>
                            {user.username.slice(0, 2).toUpperCase()}
                        </div>
                        <span className="text-[7.5px] font-black uppercase tracking-widest">Ajustes</span>
                    </button>
                </div>
            </main>
        </div>
    );
};

const SavingStatusIndicator: React.FC<{status: string}> = ({status}) => {
    if (status === 'saving') return <div className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-500"><ArrowPathIcon className="w-3 h-3 animate-spin" /> Salvando...</div>;
    if (status === 'saved') return <div className="flex items-center gap-2 text-[10px] font-black uppercase text-green-500"><CheckIcon className="w-3 h-3" /> Sincronizado</div>;
    if (status === 'error') return <div className="text-[10px] font-black uppercase text-red-500">Falha ao salvar</div>;
    return null;
};

const AdminPanel: React.FC<{ theme: any }> = ({ theme }) => {
    const [users, setUsers] = useState<User[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [resettingUserId, setResettingUserId] = useState<number | null>(null);
    const [newPassword, setNewPassword] = useState('');
    const [registrationKeyword, setRegistrationKeyword] = useState('');
    const [registrationEnabled, setRegistrationEnabled] = useState(false);
    const [isUpdatingKeyword, setIsUpdatingKeyword] = useState(false);
    const [message, setMessage] = useState<{ text: string, type: 'success' | 'error' } | null>(null);

    const fetchSystemSettings = async () => {
        try {
            const res = await fetch('/api/admin/get-system-settings');
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            setRegistrationEnabled(data.registrationEnabled === true);
        } catch {
            setMessage({ text: 'Não foi possível carregar as configurações do sistema.', type: 'error' });
        }
    };

    const fetchUsers = async () => {
        setIsLoading(true);
        try {
            const res = await fetch('/api/admin/get-users');
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            setUsers(data.users);
        } catch {
            setMessage({ text: 'Não foi possível carregar os usuários.', type: 'error' });
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchUsers();
        fetchSystemSettings();
    }, []);

    const updateRegistrationKeyword = async () => {
        if (registrationKeyword.trim().length < 16) {
            setMessage({ text: 'A palavra-chave deve ter pelo menos 16 caracteres.', type: 'error' });
            return;
        }
        setIsUpdatingKeyword(true);
        try {
            const res = await postAPI('admin/update-system-settings', { key: 'registration_keyword', value: registrationKeyword });
            const data = await res.json();
            if (res.ok) {
                setRegistrationKeyword('');
                setRegistrationEnabled(true);
                setMessage({ text: 'Palavra-chave atualizada com sucesso', type: 'success' });
            } else {
                setMessage({ text: data.error, type: 'error' });
            }
        } catch (error) {
            setMessage({ text: 'Erro ao atualizar palavra-chave', type: 'error' });
        } finally {
            setIsUpdatingKeyword(false);
        }
    };

    const togglePause = async (targetUserId: number, currentPaused: boolean) => {
        try {
            const res = await postAPI('admin/toggle-pause', { targetUserId, isPaused: !currentPaused });
            const data = await res.json();
            if (res.ok) {
                setUsers(previous => previous.map(u => u.id === targetUserId ? { ...u, isPaused: !currentPaused } : u));
                setMessage({ text: data.message, type: 'success' });
            } else {
                setMessage({ text: data.error, type: 'error' });
            }
        } catch (error) {
            setMessage({ text: 'Erro ao alterar status', type: 'error' });
        }
    };

    const handleResetPassword = async (targetUserId: number) => {
        if (newPassword.trim().length < 12) {
            setMessage({ text: 'Senha deve ter pelo menos 12 caracteres', type: 'error' });
            return;
        }
        try {
            const res = await postAPI('admin/reset-password', { targetUserId, newPassword });
            const data = await res.json();
            if (res.ok) {
                setMessage({ text: data.message, type: 'success' });
                setResettingUserId(null);
                setNewPassword('');
            } else {
                setMessage({ text: data.error, type: 'error' });
            }
        } catch (error) {
            setMessage({ text: 'Erro ao resetar senha', type: 'error' });
        }
    };

    return (
        <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-8">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className={`text-2xl md:text-3xl font-black uppercase tracking-tight text-white font-display`}>Painel Admin<span className="text-electric">.</span></h2>
                    <p className="text-[10px] uppercase text-slate-500 font-black tracking-[0.2em]">Gerenciamento de usuários e sistema</p>
                </div>
                <button onClick={fetchUsers} className="p-3 rounded-xl bg-white/5 text-electric hover:bg-white/10 transition-all active:scale-90 border border-white/10">
                    <ArrowPathIcon className={`w-6 h-6 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
            </div>

            {message && (
                <div className={`p-4 rounded-xl flex items-center gap-3 border animate-in zoom-in-95 duration-300 ${message.type === 'success' ? 'bg-[#00ff88]/10 text-[#00ff88] border-[#00ff88]/20' : 'bg-[#ff4444]/10 text-[#ff4444] border-[#ff4444]/20'}`}>
                    {message.type === 'success' ? <CheckCircleIcon className="w-5 h-5" /> : <ExclamationTriangleIcon className="w-5 h-5" />}
                    <span className="text-sm font-black uppercase tracking-widest">{message.text}</span>
                    <button onClick={() => setMessage(null)} className="ml-auto opacity-50 hover:opacity-100 transition-opacity"><XMarkIcon className="w-4 h-4" /></button>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <GlassCard theme={theme} className="lg:col-span-1">
                    <SectionTitle title="Convite de Novos Membros" icon={KeyIcon} theme={theme} />
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-6 leading-relaxed">
                        Defina a palavra-chave obrigatória para o registro de novos usuários.
                    </p>
                    <div className="space-y-6">
                        <div className="space-y-2">
                            <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1">Palavra-chave</label>
                            <input
                                type="password"
                                autoComplete="new-password"
                                value={registrationKeyword}
                                onChange={(e) => setRegistrationKeyword(e.target.value)}
                                placeholder={registrationEnabled ? 'Convite configurado' : 'Mínimo de 16 caracteres'}
                                className={`w-full h-14 px-5 rounded-none border outline-none font-black text-xs uppercase transition-all ${theme.input} border-white/10 focus:border-electric`}
                            />
                        </div>
                        <ActionButton
                            variant="primary"
                            onClick={updateRegistrationKeyword}
                            disabled={isUpdatingKeyword}
                            className="w-full h-14 rounded-xl"
                            icon={CheckCircleIcon}
                        >
                            {isUpdatingKeyword ? 'Atualizando...' : 'Atualizar Chave'}
                        </ActionButton>
                    </div>
                </GlassCard>

                <GlassCard theme={theme} className="lg:col-span-2 !p-0 overflow-hidden">
                    <div className="p-6 border-b border-white/5">
                        <SectionTitle title="Usuários Registrados" icon={UsersIcon} theme={theme} />
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-white/5">
                                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Usuário</th>
                                    <th className="hidden sm:table-cell px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Status</th>
                                    <th className="hidden md:table-cell px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Role</th>
                                    <th className="hidden lg:table-cell px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Criado em</th>
                                    <th className="hidden xl:table-cell px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Último Acesso</th>
                                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400 text-right">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {users.map(u => (
                                    <tr key={u.id} className="hover:bg-white/5 transition-colors group">
                                        <td className="px-6 py-5">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl bg-electric/10 flex items-center justify-center text-electric font-black text-[10px] md:text-xs border border-electric/20 uppercase">
                                                    {u.username.slice(0, 2).toUpperCase()}
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className="font-black text-slate-200 uppercase tracking-widest text-[10px] md:text-xs">{u.username}</span>
                                                    <span className="sm:hidden text-[8px] font-black uppercase tracking-widest text-slate-500">{u.isPaused ? 'Pausado' : 'Ativo'}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="hidden sm:table-cell px-6 py-5">
                                            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${u.isPaused ? 'bg-[#ff4444]/10 text-[#ff4444] border border-[#ff4444]/20' : 'bg-[#00ff88]/10 text-[#00ff88] border border-[#00ff88]/20'}`}>
                                                {u.isPaused ? 'Pausado' : 'Ativo'}
                                            </span>
                                        </td>
                                        <td className="hidden md:table-cell px-6 py-5">
                                            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${u.isAdmin ? 'bg-gold/10 text-gold border border-gold/20' : 'bg-slate-500/10 text-slate-500 border border-white/5'}`}>
                                                {u.isAdmin ? 'Admin' : 'User'}
                                            </span>
                                        </td>
                                        <td className="hidden lg:table-cell px-6 py-5 text-[10px] text-slate-500 font-black uppercase tracking-widest">
                                            {u.createdAt ? new Date(u.createdAt).toLocaleDateString('pt-BR') : '—'}
                                        </td>
                                        <td className="hidden xl:table-cell px-6 py-5 text-[10px] text-electric font-black uppercase tracking-widest">
                                            {u.lastLoginAt ? (
                                                <div className="flex flex-col">
                                                    <span>{new Date(u.lastLoginAt).toLocaleDateString('pt-BR')}</span>
                                                    <span className="text-[9px] opacity-70 tracking-widest">{new Date(u.lastLoginAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                                                </div>
                                            ) : (
                                                <span className="opacity-30 tracking-widest">---</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-5 text-right">
                                            <div className="flex items-center justify-end gap-2 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button 
                                                    onClick={() => togglePause(u.id, !!u.isPaused)}
                                                    disabled={u.isAdmin}
                                                    title={u.isPaused ? 'Despausar' : 'Pausar'}
                                                    className={`p-2 rounded-lg transition-all active:scale-90 ${u.isPaused ? 'bg-[#00ff88]/10 text-[#00ff88] hover:bg-[#00ff88]/20' : 'bg-[#ff4444]/10 text-[#ff4444] hover:bg-[#ff4444]/20'}`}
                                                >
                                                    {u.isPaused ? <PlayIcon className="w-4 h-4 md:w-5 md:h-5" /> : <PauseIcon className="w-4 h-4 md:w-5 md:h-5" />}
                                                </button>
                                                <button 
                                                    onClick={() => setResettingUserId(u.id)}
                                                    title="Resetar Senha"
                                                    className="p-2 rounded-lg bg-gold/10 text-gold hover:bg-gold/20 transition-all active:scale-90"
                                                >
                                                    <KeyIcon className="w-4 h-4 md:w-5 md:h-5" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </GlassCard>
            </div>

            {resettingUserId && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-charcoal/90 backdrop-blur-xl animate-in fade-in duration-300">
                    <GlassCard theme={theme} className="w-full max-w-md !p-8 border-electric/30 animate-in zoom-in-95 duration-300 rounded-3xl">
                        <div className="flex items-center gap-4 mb-8">
                            <div className="w-14 h-14 rounded-xl bg-gold/10 flex items-center justify-center text-gold border border-gold/20">
                                <KeyIcon className="w-7 h-7" />
                            </div>
                            <div>
                                <h3 className="text-xl font-black uppercase text-white font-display">Resetar Senha</h3>
                                <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest">Defina uma nova senha para o usuário</p>
                            </div>
                        </div>
                        <div className="space-y-6">
                            <div className="space-y-2">
                                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1">Nova Senha</label>
                                <input 
                                    type="password" 
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    placeholder="Mínimo 12 caracteres"
                                    className={`w-full h-14 px-5 rounded-none border outline-none font-black text-xs uppercase transition-all ${theme.input} border-white/10 focus:border-electric`}
                                />
                            </div>
                            <div className="flex gap-4 pt-4">
                                <button 
                                    onClick={() => {setResettingUserId(null); setNewPassword('');}}
                                    className="flex-1 h-14 rounded-none font-black uppercase text-[10px] tracking-widest text-slate-500 hover:text-white transition-all"
                                >
                                    Cancelar
                                </button>
                                <ActionButton 
                                    variant="primary"
                                    onClick={() => handleResetPassword(resettingUserId)}
                                    className="flex-1 h-14 rounded-none"
                                    icon={CheckCircleIcon}
                                >
                                    Confirmar
                                </ActionButton>
                            </div>
                        </div>
                    </GlassCard>
                </div>
            )}
        </div>
    );
};

// Sub-components like DashboardPanel, CompoundInterestPanel, etc., should be defined correctly here if not in separate files.
// For brevity, assuming they are within this file but omitted in the update to focus on the change.
// (I will keep the logic from the previous provided file structure)

const DashboardPanel: React.FC<any> = ({ activeBrokerage, updateBrokerageSetting, customEntryValue, setCustomEntryValue, customPayout, setCustomPayout, addRecord, deleteTrade, deleteTransaction, selectedDateString, setSelectedDate, dailyRecordForSelectedDay, transactionsForSelectedDay, currentBalanceForDashboard, isDarkMode, isPrivacyMode, setIsPrivacyMode, dailyGoalTarget, records }) => {
    const theme = useThemeClasses(isDarkMode);
    const [quantity, setQuantity] = useState('1');
    const [isAdding, setIsAdding] = useState(false);
    const [isNextTradeSoros, setIsNextTradeSoros] = useState(false);
    const [entryMode, setEntryMode] = useState<'fixed' | 'percentage'>(activeBrokerage?.entryMode || 'percentage');

    useEffect(() => {
        if (activeBrokerage?.entryMode) {
            setEntryMode(activeBrokerage.entryMode);
        }
    }, [activeBrokerage?.entryMode]);

    if (!activeBrokerage) return <div className="p-8 text-center opacity-50">Carregando dados da corretora...</div>;

    const currencySymbol = activeBrokerage.currency === 'USD' ? '$' : 'R$';
    
    const currentProfit = dailyRecordForSelectedDay?.netProfitUSD ?? 0;
    const currentBalance = currentBalanceForDashboard;

    const entry = customEntryValue.trim() === '' ? 0 : Number(customEntryValue);
    const entryValueNum = roundMoney(entryMode === 'fixed' || isNextTradeSoros ? entry : currentBalance * entry / 100);

    const handlePayoutChange = (value: string) => {
        setCustomPayout(value);
        const payout = Number(value);
        if (value.trim() && Number.isFinite(payout) && payout >= 0 && payout <= 100) {
            void updateBrokerageSetting(activeBrokerage.id, 'payoutPercentage', payout);
        }
    };

    const handleQuickAdd = async (type: Trade['result']) => {
        const payout = customPayout.trim() === '' ? NaN : Number(customPayout);
        setIsAdding(true);
        try {
            if (!await addRecord(type, Number(quantity), entryMode, entry, payout, isNextTradeSoros)) return;
            setQuantity('1');
            setIsNextTradeSoros(false);
            if (isNextTradeSoros) setCustomEntryValue(String(activeBrokerage.entryValue));
            toast.success(`Operação ${type.toUpperCase()} adicionada!`);
        } finally {
            setIsAdding(false);
        }
    };

    const handleSoros = () => {
        if (!dailyRecordForSelectedDay?.trades?.length) return;
        const trades = dailyRecordForSelectedDay.trades;
        const lastTrade = trades[trades.length - 1];
        const profit = lastTrade.result === 'win' ? (lastTrade.entryValue * (lastTrade.payoutPercentage / 100)) : 0;
        const sorosValue = lastTrade.entryValue + profit;
        setCustomEntryValue(sorosValue.toFixed(2));
        setIsNextTradeSoros(true);
    };

    const winRate = ((dailyRecordForSelectedDay?.winCount || 0) + (dailyRecordForSelectedDay?.lossCount || 0)) > 0 
        ? (((dailyRecordForSelectedDay?.winCount || 0) / ((dailyRecordForSelectedDay?.winCount || 0) + (dailyRecordForSelectedDay?.lossCount || 0))) * 100).toFixed(1) : '0.0';
    
    const dailyGoalPercent = dailyGoalTarget > 0 ? (currentProfit / dailyGoalTarget) * 100 : 0;

    const payoutNum = parseFloat(customPayout) || 0;
    const qty = Number(quantity);
    const qtyNum = Number.isSafeInteger(qty) && qty > 0 && qty <= 1000 ? qty : 0;
    const estimatedProfit = Number.isFinite(entryValueNum) ? roundMoney(entryValueNum * payoutNum / 100 * qtyNum) : 0;
    const estimatedLoss = Number.isFinite(entryValueNum) ? roundMoney(entryValueNum * qtyNum) : 0;

    const stopWinReached = activeBrokerage.stopGainTrades > 0 && dailyRecordForSelectedDay && dailyRecordForSelectedDay.winCount >= activeBrokerage.stopGainTrades;
    const stopLossReached = activeBrokerage.stopLossTrades > 0 && dailyRecordForSelectedDay && dailyRecordForSelectedDay.lossCount >= activeBrokerage.stopLossTrades;

    const kpis = [
        { label: 'Banca Atual', val: currentBalance, isCurrency: true, icon: PieChartIcon, color: 'text-white' },
        { label: 'Lucro Diário', val: currentProfit, isCurrency: true, icon: TrendingUpIcon, color: currentProfit >= 0 ? 'text-[#00ff88]' : 'text-[#ff4444]' },
        { label: 'Meta Diária', val: dailyGoalTarget, isCurrency: true, subVal: `${Math.min(100, dailyGoalPercent).toFixed(0)}% Alcançado`, icon: TargetIcon, color: dailyGoalPercent >= 100 ? 'text-[#00ff88]' : 'text-electric' },
        { label: 'Win Rate', val: parseFloat(winRate), isPercent: true, icon: TrophyIcon, color: 'text-gold' },
    ];

    // Chart Data
    const chartData = useMemo(() => {
        const brokerageRecords = records.filter((r: any) => r.brokerageId === activeBrokerage?.id);
        const sorted = [...brokerageRecords].sort(compareRecords);

        return sorted.slice(-15).map(r => {
            const balance = recordBalance(r);
            return {
                date: r.recordType === 'day' ? r.id.slice(5) : r.date.slice(5),
                balance: balance
            };
        });
    }, [records, activeBrokerage]);

    return (
        <div className="p-4 md:p-8 space-y-8 max-w-7xl mx-auto">
            <div className="flex flex-col md:flex-row md:justify-between items-start gap-4">
                <div className="flex items-center gap-4">
                    <div>
                        <h2 className={`text-2xl lg:text-4xl font-black tracking-tight ${theme.text} uppercase font-display`}>Dashboard<span className="text-electric">.</span></h2>
                        <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${theme.textMuted}`}>Operações e gestão em tempo real.</p>
                    </div>
                    <button 
                        onClick={() => setIsPrivacyMode(!isPrivacyMode)}
                        className={`p-2 rounded-none border transition-all ${isPrivacyMode ? 'bg-electric text-charcoal border-electric' : 'bg-white/5 text-slate-400 border-white/10 hover:text-white'}`}
                        title={isPrivacyMode ? "Mostrar Saldo" : "Ocultar Saldo"}
                    >
                        {isPrivacyMode ? <EyeSlashIcon className="w-5 h-5" /> : <EyeIcon className="w-5 h-5" />}
                    </button>
                </div>
                <input 
                    type="date" 
                    value={selectedDateString} 
                    onChange={event => { if (event.target.value) setSelectedDate(new Date(event.target.value + 'T12:00:00')); }}
                    className={`w-full md:w-auto border rounded-lg px-6 py-3 text-sm font-black uppercase tracking-widest focus:outline-none ${theme.input} border-white/10`} 
                />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {kpis.map((kpi, i) => (
                        <GlassCard key={i} theme={theme} className="flex flex-col justify-between group hover:border-electric/30 transition-all duration-300 relative overflow-hidden">
                            <div className="flex justify-between items-start mb-2">
                                <p className="text-[10px] uppercase font-black text-slate-500 tracking-[0.2em]">{kpi.label}</p>
                                <kpi.icon className={`w-4 h-4 ${kpi.color} opacity-30 group-hover:opacity-100 transition-opacity`} />
                            </div>
                            
                            <div className={`text-xl md:text-3xl font-black ${kpi.color} truncate tracking-tighter transition-all duration-500 ${isPrivacyMode && kpi.label === 'Banca Atual' ? 'blur-md select-none opacity-50' : ''}`}>
                                {kpi.isCurrency && (
                                    <span className="mr-1 opacity-50 text-[0.6em]">{kpi.val >= 0 ? '' : '-'}{currencySymbol}</span>
                                )}
                                <CountUp 
                                    end={Math.abs(kpi.val)} 
                                    decimals={2} 
                                    duration={2} 
                                    separator="." 
                                    decimal="," 
                                />
                                {kpi.isPercent && <span className="text-[0.6em] opacity-50 ml-1">%</span>}
                            </div>

                            {kpi.label === 'Meta Diária' && (
                                <div className="mt-4 space-y-2">
                                    <div className="flex justify-between text-[8px] font-black uppercase tracking-[0.2em] text-slate-500">
                                        <span>Progresso</span>
                                        <span className={dailyGoalPercent >= 100 ? 'text-[#00ff88]' : 'text-electric'}>{dailyGoalPercent.toFixed(1)}%</span>
                                    </div>
                                    <div className="w-full bg-white/5 h-1 rounded-full overflow-hidden border border-white/5">
                                        <motion.div 
                                            initial={{ width: 0 }}
                                            animate={{ width: `${Math.min(100, dailyGoalPercent)}%` }}
                                            transition={{ duration: 1.5, ease: "easeOut" }}
                                            className={`h-full transition-all duration-1000 shadow-[0_0_15px_rgba(30,215,96,0.3)] ${dailyGoalPercent >= 100 ? 'bg-[#00ff88]' : 'bg-electric'}`}
                                        />
                                    </div>
                                </div>
                            )}
                        </GlassCard>
                    ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <GlassCard theme={theme} className="flex flex-col h-full">
                    <SectionTitle title="Nova Operação" subtitle="Registre seu resultado" icon={CalculatorIcon} theme={theme} />
                    
                    <div className="flex bg-white/5 p-1 rounded-xl border border-white/10 mb-6 font-display">
                        <button 
                            onClick={() => setEntryMode('fixed')}
                            className={`flex-1 py-3 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${entryMode === 'fixed' ? 'bg-electric text-charcoal shadow-lg' : 'text-slate-500 hover:text-slate-300'}`}
                        >
                            Fixo
                        </button>
                        <button 
                            onClick={() => setEntryMode('percentage')}
                            className={`flex-1 py-3 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${entryMode === 'percentage' ? 'bg-electric text-charcoal shadow-lg' : 'text-slate-500 hover:text-slate-300'}`}
                        >
                            % Banca
                        </button>
                    </div>

                    <div className="space-y-4 flex-1 flex flex-col justify-between">
                        <div className="space-y-4">
                            <div className="grid grid-cols-3 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Entrada ({entryMode === 'fixed' ? currencySymbol : '%'})</label>
                                    <input 
                                        type="number" 
                                        value={customEntryValue}
                                        onChange={(e) => setCustomEntryValue(e.target.value)}
                                        className={`w-full px-4 py-3 rounded-lg font-black text-sm uppercase tracking-widest ${theme.input} border border-white/10`}
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Payout %</label>
                                    <input 
                                        type="number" 
                                        value={customPayout}
                                        onChange={(e) => handlePayoutChange(e.target.value)}
                                        className={`w-full px-4 py-3 rounded-lg font-black text-sm uppercase tracking-widest ${theme.input} border border-white/10`}
                                    />
                                </div>
                                <div>
                                    <label htmlFor="trade-quantity" className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Quantidade</label>
                                    <input id="trade-quantity" type="number" min={1} max={1000} step={1} value={quantity}
                                        onChange={event => setQuantity(event.target.value)}
                                        className={`w-full px-4 py-3 rounded-lg font-black text-sm tracking-widest ${theme.input} border border-white/10`}
                                    />
                                </div>
                            </div>

                            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                                <div className="flex justify-between items-center mb-2">
                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Estimativa</span>
                                    <span className="text-[10px] font-black uppercase tracking-widest text-gold bg-gold/10 px-2 py-0.5 rounded-full border border-gold/20">Soros Ativo: {isNextTradeSoros ? 'Sim' : 'Não'}</span>
                                </div>
                                <div className="flex justify-between items-end">
                                    <div>
                                        <p className="text-[10px] font-black uppercase text-slate-500 tracking-widest leading-none">Se Win</p>
                                        <p className="text-xl font-black text-[#00ff88] tracking-widest leading-none">+{currencySymbol} {formatMoney(estimatedProfit)}</p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest leading-none">Se Loss</p>
                                        <p className="text-xl font-black text-[#ff4444] tracking-widest leading-none">-{currencySymbol} {formatMoney(estimatedLoss)}</p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-4 pt-4">
                            <div className="flex gap-4">
                                <ActionButton 
                                    variant="success" 
                                    className="flex-1" 
                                    onClick={() => handleQuickAdd('win')}
                                    disabled={isAdding || stopWinReached || stopLossReached}
                                >
                                    WIN
                                </ActionButton>
                                <ActionButton 
                                    variant="danger" 
                                    className="flex-1" 
                                    onClick={() => handleQuickAdd('loss')}
                                    disabled={isAdding || stopWinReached || stopLossReached}
                                >
                                    LOSS
                                </ActionButton>
                            </div>

                            <ActionButton 
                                variant="ghost" 
                                className="w-full" 
                                onClick={handleSoros}
                                icon={BoltIcon}
                            >
                                Calcular Soros
                            </ActionButton>

                            {(stopWinReached || stopLossReached) && (
                                <div className={`p-4 rounded-xl border-2 ${stopWinReached ? 'bg-[#00ff88]/10 border-[#00ff88]/50 text-[#00ff88]' : 'bg-[#ff4444]/10 border-[#ff4444]/50 text-[#ff4444]'} text-center font-black uppercase tracking-[0.22em] text-[10px]`}>
                                    <p className="text-[10px] font-black uppercase tracking-widest">
                                        {stopWinReached ? 'Meta Batida! Pare por hoje.' : 'Stop Loss Atingido! Volte amanhã.'}
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                </GlassCard>

                <GlassCard theme={theme} className="flex flex-col h-full">
                    <SectionTitle title="Histórico do Dia" subtitle="Operações realizadas hoje" icon={ListBulletIcon} theme={theme} />
                    <div className="overflow-y-auto custom-scrollbar flex-1 max-h-[400px]">
                        <table className="w-full">
                            <thead>
                                <tr className="border-b border-white/5">
                                    <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Hora</th>
                                    <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Res</th>
                                    <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Valor</th>
                                    <th className="text-right py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {dailyRecordForSelectedDay?.trades?.map((trade: Trade, i: number) => (
                                    <tr key={i} className="group hover:bg-white/5 transition-colors">
                                        <td className="py-4 text-[10px] font-bold text-slate-400">
                                            {new Date(trade.timestamp || Date.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                        </td>
                                        <td className="py-4">
                                            <span className={`px-2 py-1 rounded-none text-[8px] font-black uppercase tracking-widest ${
                                                trade.result === 'win' 
                                                    ? 'bg-[#00ff88]/10 text-[#00ff88] border border-[#00ff88]/20' 
                                                    : 'bg-[#ff4444]/10 text-[#ff4444] border border-[#ff4444]/20'
                                            }`}>
                                                {trade.result === 'win' ? 'WIN' : 'LOSS'}
                                            </span>
                                        </td>
                                        <td className="py-4">
                                            <span className={`text-[10px] font-black uppercase tracking-widest ${trade.result === 'win' ? 'text-[#00ff88]' : 'text-[#ff4444]'}`}>
                                                {trade.result === 'win' ? '+' : '-'}{currencySymbol}{trade.result === 'win' ? (trade.entryValue * (trade.payoutPercentage / 100)).toFixed(2) : trade.entryValue.toFixed(2)}
                                            </span>
                                        </td>
                                        <td className="py-4 text-right">
                                            <button 
                                                onClick={() => deleteTrade(trade.id, selectedDateString)}
                                                className="p-1 text-slate-600 hover:text-red-500 transition-colors"
                                            >
                                                <TrashIcon className="w-3 h-3" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {transactionsForSelectedDay.map((transaction: TransactionRecord) => (
                                    <tr key={transaction.id}>
                                        <td className="py-4 text-[10px] font-bold text-slate-400">
                                            {transaction.timestamp ? new Date(transaction.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—'}
                                        </td>
                                        <td className="py-4 text-[10px] font-black text-slate-400">
                                            {transaction.recordType === 'deposit' ? 'Depósito' : 'Saque'}
                                        </td>
                                        <td className="py-4 text-[10px] font-black text-slate-300">
                                            {transaction.recordType === 'deposit' ? '+' : '-'}{currencySymbol} {formatMoney(transaction.amountUSD)}
                                        </td>
                                        <td className="py-4 text-right">
                                            <button type="button" aria-label="Excluir movimentação" onClick={() => deleteTransaction(transaction.id)}
                                                className="p-1 text-slate-600 hover:text-red-500 transition-colors">
                                                <TrashIcon className="w-3 h-3" />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {!dailyRecordForSelectedDay?.trades.length && transactionsForSelectedDay.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="py-8 text-center text-[10px] font-medium text-slate-500 italic">
                                            Vazio
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </GlassCard>
            </div>
        </div>
    );
};

// ... Omitted other panels as they remain the same as previous logic ...
const CompoundInterestPanel: React.FC<any> = ({ isDarkMode, activeBrokerage, records }) => {
    const theme = useThemeClasses(isDarkMode);
    const currencySymbol = activeBrokerage?.currency === 'USD' ? '$' : 'R$';
    
    const [projMetaPercent, setProjMetaPercent] = useState(10);
    const [projStopPercent, setProjStopPercent] = useState(3);
    const [projEntryPercent, setProjEntryPercent] = useState(1);

    const tableData = useMemo(() => {
        if (!activeBrokerage) return [];
        const rows = [];
        const sortedRealRecords = (records as AppRecord[]).filter(record =>
            record.brokerageId === activeBrokerage.id && (record.recordType !== 'day' || record.trades.length > 0)
        ).sort(compareRecords);
        const startDate = sortedRealRecords.length ? new Date(recordDate(sortedRealRecords[0]) + 'T12:00:00') : new Date();
        startDate.setHours(12,0,0,0);
        let runningBalance = activeBrokerage?.initialBalance || 0;
        
        const todayStr = getLocalDateString();
        
        for (let i = 0; i < 30; i++) {
            const currentDate = new Date(startDate);
            currentDate.setDate(startDate.getDate() + i);
            const dateId = getLocalDateString(currentDate);
            const isPast = dateId < todayStr;
            
            const dayRecords = records.filter((r: any) => 
                recordDate(r) === dateId &&
                r.brokerageId === activeBrokerage?.id
            ).sort(compareRecords);

            const realRecord = dayRecords.find((r: any) => r.recordType === 'day' && r.trades.length > 0);
            const transactions = dayRecords.filter((r: any) => r.recordType === 'deposit' || r.recordType === 'withdrawal');
            const transProfit = transactions.reduce((acc: number, t: any) => acc + (t.recordType === 'deposit' ? t.amountUSD : -t.amountUSD), 0);
            
            let initial = runningBalance, profit, final, isProjection, status = 'META BATIDA', hasOperation = false;
            const targetProfit = initial * (projMetaPercent / 100);
            const stopValue = initial * (projStopPercent / 100);
            const entryValue = initial * (projEntryPercent / 100);
            
            if (realRecord) {
                profit = realRecord.netProfitUSD + transProfit; 
                final = roundMoney(initial + profit);
                status = profit >= 0 ? 'META BATIDA' : 'STOP-LOSS';
                isProjection = false;
                hasOperation = true;
            } else if (transactions.length > 0) {
                profit = transProfit;
                final = initial + profit;
                status = profit >= 0 ? 'META BATIDA' : 'STOP-LOSS';
                isProjection = false;
                hasOperation = true;
            } else {
                isProjection = true; 
                if (isPast) {
                    profit = 0;
                    final = initial;
                    status = 'SEM OPERAÇÃO';
                    hasOperation = false;
                } else {
                    profit = targetProfit;
                    final = initial + profit;
                    status = 'META BATIDA';
                    hasOperation = true; // Planned operation
                }
            }
            rows.push({ 
                diaTrade: i + 1, 
                dateId, 
                dateDisplay: currentDate.toLocaleDateString('pt-BR'), 
                initial, 
                profit, 
                final, 
                isProjection, 
                status,
                hasOperation,
                metaPercent: projMetaPercent,
                targetProfit,
                stopValue,
                entryValue
            });
            runningBalance = final;
        }

        // We keep all rows now to show the "SEM OPERAÇÃO" gaps if they exist within the 30-day window
        return rows.map((row, index) => ({
            ...row,
            diaTrade: index + 1
        }));
    }, [records, activeBrokerage?.id, activeBrokerage?.initialBalance, projMetaPercent, projStopPercent, projEntryPercent]);

    return (
        <div className="p-4 md:p-8 space-y-8 max-w-7xl mx-auto">
            <div className="flex flex-col md:flex-row md:justify-between items-start gap-4">
                <div>
                    <h2 className={`text-2xl lg:text-4xl font-black tracking-tight ${theme.text} uppercase font-display`}>Juros Compostos<span className="text-electric">.</span></h2>
                    <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${theme.textMuted}`}>Projeção baseada no histórico real e metas futuras.</p>
                </div>
            </div>

            <GlassCard theme={theme}>
                <div className="overflow-x-auto custom-scrollbar">
                    <table className="w-full min-w-[800px]">
                        <thead>
                            <tr className="border-b border-white/5">
                                <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Data</th>
                                <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Capital</th>
                                <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                    <div className="flex flex-col items-start gap-1">
                                        <span>Meta</span>
                                        <div className="flex items-center gap-1">
                                            <input type="number" value={projMetaPercent} onChange={e => setProjMetaPercent(parseFloat(e.target.value) || 0)} className={`w-12 h-6 px-1 rounded-sm border text-[10px] text-center font-black outline-none ${theme.input} border-white/10`} />
                                            <span className="opacity-30 font-black">%</span>
                                        </div>
                                    </div>
                                </th>
                                <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Lucro</th>
                                <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Status</th>
                                <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                    <div className="flex flex-col items-start gap-1">
                                        <span>Stop</span>
                                        <div className="flex items-center gap-1">
                                            <input type="number" value={projStopPercent} onChange={e => setProjStopPercent(parseFloat(e.target.value) || 0)} className={`w-12 h-6 px-1 rounded-sm border text-[10px] text-center font-black outline-none ${theme.input} border-white/10`} />
                                            <span className="opacity-30 font-black">%</span>
                                        </div>
                                    </div>
                                </th>
                                <th className="text-right py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                    <div className="flex flex-col items-end gap-1">
                                        <span>Entrada</span>
                                        <div className="flex items-center gap-1">
                                            <input type="number" value={projEntryPercent} onChange={e => setProjEntryPercent(parseFloat(e.target.value) || 0)} className={`w-12 h-6 px-1 rounded-sm border text-[10px] text-center font-black outline-none ${theme.input} border-white/10`} />
                                            <span className="opacity-30 font-black">%</span>
                                        </div>
                                    </div>
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                            {tableData.map((row) => (
                                <tr key={row.dateId} className={`group transition-colors hover:bg-white/5 ${row.isProjection ? 'opacity-40 grayscale-[0.5]' : row.status === 'STOP-LOSS' ? 'bg-[#ff4444]/5' : ''}`}>
                                    <td className="py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                        {row.hasOperation ? row.dateDisplay : ''}
                                    </td>
                                    <td className="py-4 text-[10px] font-black uppercase tracking-widest text-slate-300">{currencySymbol} {formatMoney(row.initial)}</td>
                                    <td className="py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">{row.metaPercent}%</td>
                                    <td className="py-4 text-sm font-black text-electric uppercase tracking-widest">{currencySymbol} {formatMoney(row.targetProfit)}</td>
                                    <td className="py-4">
                                        <span className={`px-3 py-1 rounded-full text-[10px] font-black tracking-widest ${row.status === 'META BATIDA' ? 'bg-[#00ff88]/20 text-[#00ff88]' : row.status === 'STOP-LOSS' ? 'bg-[#ff4444]/20 text-[#ff4444]' : 'bg-slate-500/20 text-slate-500'}`}>
                                            {row.status}
                                        </span>
                                    </td>
                                    <td className="py-4 text-[10px] font-black uppercase tracking-widest text-[#ff4444]/80">{currencySymbol} {formatMoney(row.stopValue)}</td>
                                    <td className="py-4 text-right text-[10px] font-black uppercase tracking-widest text-slate-500">{currencySymbol} {formatMoney(row.entryValue)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </GlassCard>
        </div>
    );
};

const CalendarHistory: React.FC<any> = ({ isDarkMode, activeBrokerage, records }) => {
    const theme = useThemeClasses(isDarkMode);
    const [currentDate, setCurrentDate] = useState(new Date());

    const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
    const startDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const totalDays = daysInMonth(year, month);
    const startDay = startDayOfMonth(year, month);

    const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
    const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

    const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const monthName = currentDate.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });

    const dailyProfits = useMemo(() => {
        const profits: Record<string, number> = {};
        records.filter((r: any): r is DailyRecord => r.recordType === 'day' && r.brokerageId === activeBrokerage?.id)
            .forEach((r: DailyRecord) => {
                profits[r.id] = r.netProfitUSD;
            });
        return profits;
    }, [records, activeBrokerage]);

    const calendarDays = [];
    for (let i = 0; i < startDay; i++) calendarDays.push(null);
    for (let d = 1; d <= totalDays; d++) calendarDays.push(d);

    return (
        <GlassCard theme={theme} className="w-full max-w-xl mx-auto">
            <div className="flex items-center justify-between mb-6">
                <button onClick={prevMonth} className="p-2 hover:bg-white/5 rounded-lg transition-all active:scale-90"><ChevronLeftIcon className="w-5 h-5" /></button>
                <h3 className="text-sm md:text-base font-black uppercase tracking-[0.2em] text-electric">{monthName}</h3>
                <button onClick={nextMonth} className="p-2 hover:bg-white/5 rounded-lg transition-all active:scale-90"><ChevronRightIcon className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-7 gap-1 md:gap-2">
                {dayNames.map(day => (
                    <div key={day} className="text-center text-[8px] font-black uppercase text-slate-500 py-2 tracking-widest">{day}</div>
                ))}
                {calendarDays.map((day, idx) => {
                    if (day === null) return <div key={`empty-${idx}`} className="aspect-square" />;
                    
                    const dateId = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                    const profit = dailyProfits[dateId];
                    const isToday = getLocalDateString() === dateId;

                    return (
                        <div key={dateId} className={`aspect-square rounded-lg border border-white/5 flex flex-col items-center justify-center p-1 relative transition-all hover:brightness-125 cursor-default ${isToday ? 'ring-1 ring-electric' : ''} ${profit !== undefined ? (profit >= 0 ? 'bg-[#00ff88]/10' : 'bg-[#ff4444]/10') : 'bg-white/5'}`}>
                            <span className="text-[8px] font-black opacity-30 mb-1">{day}</span>
                            {profit !== undefined && (
                                <span className={`text-[8px] font-black ${profit >= 0 ? 'text-[#00ff88]' : 'text-[#ff4444]'}`}>
                                    {profit >= 0 ? '+' : ''}{formatMoney(profit)}
                                </span>
                            )}
                        </div>
                    );
                })}
            </div>
            <div className="mt-6 flex justify-center gap-6 text-[10px] font-black uppercase tracking-widest opacity-40">
                <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-[#22c55e]" /> Lucro</div>
                <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-[#ef4444]" /> Prejuízo</div>
            </div>
        </GlassCard>
    );
};

const HistoryPanel: React.FC<any> = ({ isDarkMode, isPrivacyMode, activeBrokerage, records }) => {
    const theme = useThemeClasses(isDarkMode);
    const currencySymbol = activeBrokerage?.currency === 'USD' ? '$' : 'R$';
    const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'monthly' | 'calendar'>('calendar');
    
    // Chart Data logic moved from Dashboard
    const chartData = useMemo(() => {
        const brokerageRecords = records.filter((r: any) => r.brokerageId === activeBrokerage?.id);
        const sorted = [...brokerageRecords].sort(compareRecords);

        return sorted.slice(-30).map(r => {
            const balance = recordBalance(r);
            return {
                date: r.recordType === 'day' ? r.id.slice(5) : r.date.slice(5),
                balance: balance
            };
        });
    }, [records, activeBrokerage]);

    const [filterStartDate, setFilterStartDate] = useState('');
    const [filterEndDate, setFilterEndDate] = useState('');
    const [filterMinProfit, setFilterMinProfit] = useState('');
    const [filterMaxProfit, setFilterMaxProfit] = useState('');
    const [showFilters, setShowFilters] = useState(false);

    const handleExport = (format: 'json' | 'csv') => {
        const dataToExport = stats.map((s: any) => ({
            Data: s.label,
            Lucro: s.profit.toFixed(2),
            Wins: s.wins,
            Losses: s.losses,
            Total: s.total,
            WinRate: s.winRate.toFixed(2) + '%'
        }));

        if (format === 'json') {
            const blob = new Blob([JSON.stringify(dataToExport, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `historico_${viewMode}_${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
        } else {
            const headers = Object.keys(dataToExport[0]).join(',');
            const rows = dataToExport.map((obj: any) => Object.values(obj).join(',')).join('\n');
            const csvContent = `${headers}\n${rows}`;
            const blob = new Blob([csvContent], { type: 'text/csv' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `historico_${viewMode}_${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
        }
    };

    const stats = useMemo(() => {
        let dayRecords = records.filter((r: AppRecord): r is DailyRecord => r.recordType === 'day' && r.brokerageId === activeBrokerage?.id && r.trades.length > 0);
        
        // Apply Filters
        if (filterStartDate) dayRecords = dayRecords.filter((r: DailyRecord) => r.id >= filterStartDate);
        if (filterEndDate) dayRecords = dayRecords.filter((r: DailyRecord) => r.id <= filterEndDate);
        if (filterMinProfit) dayRecords = dayRecords.filter((r: DailyRecord) => r.netProfitUSD >= parseFloat(filterMinProfit));
        if (filterMaxProfit) dayRecords = dayRecords.filter((r: DailyRecord) => r.netProfitUSD <= parseFloat(filterMaxProfit));

        if (viewMode === 'daily') {
            return dayRecords.sort((a: DailyRecord, b: DailyRecord) => b.id.localeCompare(a.id)).map((r: DailyRecord) => ({
                id: r.id,
                label: new Date(r.id + 'T12:00:00').toLocaleDateString('pt-BR'),
                profit: r.netProfitUSD,
                wins: r.winCount,
                losses: r.lossCount,
                total: r.winCount + r.lossCount,
                winRate: (r.winCount + r.lossCount) > 0 ? (r.winCount / (r.winCount + r.lossCount)) * 100 : 0
            }));
        }

        if (viewMode === 'weekly') {
            const weeks: Record<string, any> = {};
            dayRecords.forEach((r: DailyRecord) => {
                const date = new Date(r.id + 'T12:00:00');
                const day = date.getDay();
                const diff = date.getDate() - day + (day === 0 ? -6 : 1); // Adjust to Monday
                const monday = new Date(date.setDate(diff));
                const weekId = getLocalDateString(monday);
                
                if (!weeks[weekId]) {
                    weeks[weekId] = { id: weekId, label: `Semana de ${monday.toLocaleDateString('pt-BR')}`, profit: 0, wins: 0, losses: 0, total: 0 };
                }
                weeks[weekId].profit += r.netProfitUSD;
                weeks[weekId].wins += r.winCount;
                weeks[weekId].losses += r.lossCount;
                weeks[weekId].total += (r.winCount + r.lossCount);
            });
            return Object.values(weeks).sort((a, b) => b.id.localeCompare(a.id)).map(w => ({
                ...w,
                winRate: w.total > 0 ? (w.wins / w.total) * 100 : 0
            }));
        }

        if (viewMode === 'monthly') {
            const months: Record<string, any> = {};
            dayRecords.forEach((r: DailyRecord) => {
                const monthId = r.id.slice(0, 7); // YYYY-MM
                if (!months[monthId]) {
                    const [year, month] = monthId.split('-');
                    const date = new Date(parseInt(year), parseInt(month) - 1, 1);
                    const label = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
                    months[monthId] = { id: monthId, label: label.charAt(0).toUpperCase() + label.slice(1), profit: 0, wins: 0, losses: 0, total: 0 };
                }
                months[monthId].profit += r.netProfitUSD;
                months[monthId].wins += r.winCount;
                months[monthId].losses += r.lossCount;
                months[monthId].total += (r.winCount + r.lossCount);
            });
            return Object.values(months).sort((a, b) => b.id.localeCompare(a.id)).map(m => ({
                ...m,
                winRate: m.total > 0 ? (m.wins / m.total) * 100 : 0
            }));
        }

        return [];
    }, [records, viewMode]);

    return (
        <div className="p-4 md:p-8 space-y-8 max-w-7xl mx-auto">
            <div className="flex flex-col md:flex-row md:justify-between items-start gap-4">
                <div>
                    <h2 className={`text-2xl lg:text-4xl font-black tracking-tight ${theme.text} uppercase font-display`}>Histórico<span className="text-electric">.</span></h2>
                    <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${theme.textMuted}`}>Análise detalhada de performance.</p>
                </div>
                <div className="flex gap-2 w-full md:w-auto">
                    <ActionButton variant="ghost" onClick={() => setShowFilters(!showFilters)} icon={FunnelIcon} className="rounded-none">
                        Filtros
                    </ActionButton>
                </div>
            </div>

            <div className="flex bg-white/5 p-1 rounded-none border border-white/10 max-w-md mx-auto font-display">
                {(['calendar', 'daily', 'weekly', 'monthly'] as const).map((mode) => (
                    <button 
                        key={mode}
                        onClick={() => setViewMode(mode)}
                        className={`flex-1 py-3 rounded-none text-[10px] font-black uppercase tracking-widest transition-all ${viewMode === mode ? 'bg-electric text-charcoal shadow-lg shadow-electric/20' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                        {mode === 'calendar' ? 'Cal' : mode === 'daily' ? 'Dia' : mode === 'weekly' ? 'Sem' : 'Mês'}
                    </button>
                ))}
            </div>

            {showFilters && (
                <GlassCard theme={theme} className="animate-in slide-in-from-top-4 duration-300">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Início</label>
                            <input type="date" value={filterStartDate} onChange={e => setFilterStartDate(e.target.value)} className={`w-full h-10 px-4 rounded-none border focus:ring-1 focus:ring-electric outline-none font-black text-xs uppercase ${theme.input} border-white/10`} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Fim</label>
                            <input type="date" value={filterEndDate} onChange={e => setFilterEndDate(e.target.value)} className={`w-full h-10 px-4 rounded-none border focus:ring-1 focus:ring-electric outline-none font-black text-xs uppercase ${theme.input} border-white/10`} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Lucro Mín</label>
                            <input type="number" value={filterMinProfit} onChange={e => setFilterMinProfit(e.target.value)} placeholder="0.00" className={`w-full h-10 px-4 rounded-none border focus:ring-1 focus:ring-electric outline-none font-black text-xs uppercase ${theme.input} border-white/10`} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Lucro Máx</label>
                            <input type="number" value={filterMaxProfit} onChange={e => setFilterMaxProfit(e.target.value)} placeholder="0.00" className={`w-full h-10 px-4 rounded-none border focus:ring-1 focus:ring-electric outline-none font-black text-xs uppercase ${theme.input} border-white/10`} />
                        </div>
                    </div>
                </GlassCard>
            )}

            {/* Relatório e Gráfico */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2">
                    <GlassCard theme={theme} className="h-full">
                        <div className="flex items-center justify-between mb-6">
                            <SectionTitle title={`Relatório ${viewMode === 'daily' ? 'Diário' : viewMode === 'weekly' ? 'Semanal' : 'Mensal'}`} subtitle="Performance consolidada" icon={ChartBarIcon} theme={theme} />
                            <div className="flex gap-2">
                                <button onClick={() => handleExport('json')} className="p-2 hover:bg-white/5 rounded-none transition-colors text-slate-400 hover:text-white" title="Exportar JSON"><DocumentTextIcon className="w-5 h-5" /></button>
                                <button onClick={() => handleExport('csv')} className="p-2 hover:bg-white/5 rounded-none transition-colors text-slate-400 hover:text-white" title="Exportar CSV"><ListBulletIcon className="w-5 h-5" /></button>
                            </div>
                        </div>
                        <div className="overflow-x-auto custom-scrollbar">
                            <table className="w-full min-w-[500px]">
                                <thead>
                                    <tr className="border-b border-white/5">
                                        <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Período</th>
                                        <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Lucro Líquido</th>
                                        <th className="text-right py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">W / L</th>
                                        <th className="text-right py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Win Rate</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                    {stats.map((s: any, i: number) => {
                                        const isToday = s.id === getLocalDateString();
                                        const yesterday = new Date();
                                        yesterday.setDate(yesterday.getDate() - 1);
                                        const isYesterday = s.id === getLocalDateString(yesterday);
                                        
                                        const showSeparator = viewMode === 'daily' && (isToday || isYesterday);
                                        
                                        return (
                                            <React.Fragment key={i}>
                                                {showSeparator && (i === 0 || stats[i-1].id !== s.id) && (
                                                    <tr className="bg-white/5">
                                                        <td colSpan={4} className="py-2 px-4 text-[8px] font-black uppercase tracking-[0.2em] text-electric">
                                                            {isToday ? 'Hoje' : 'Ontem'}
                                                        </td>
                                                    </tr>
                                                )}
                                <tr className="group hover:bg-white/10 transition-colors border-l-4 border-transparent hover:border-electric">
                                                    <td className="py-4 text-[10px] md:text-xs font-black uppercase tracking-widest text-slate-500">{s.label}</td>
                                                    <td className={`py-4 text-xs md:text-sm font-black ${s.profit >= 0 ? 'text-[#00ff88]' : 'text-[#ff4444]'} ${isPrivacyMode ? 'blur-sm select-none opacity-50' : ''}`}>
                                                        {s.profit >= 0 ? '+' : '-'}{currencySymbol}
                                                        <CountUp end={Math.abs(s.profit)} decimals={2} duration={1} separator="." decimal="," />
                                                    </td>
                                                    <td className="hidden sm:table-cell py-4 text-right text-xs font-black tracking-widest">
                                                        <span className="text-[#00ff88]">{s.wins}</span>
                                                        <span className="mx-1 opacity-20">/</span>
                                                        <span className="text-[#ff4444]">{s.losses}</span>
                                                    </td>
                                                    <td className="py-4 text-right">
                                                        <span className="text-[10px] md:text-xs font-black text-white tracking-widest">{s.winRate.toFixed(1)}%</span>
                                                    </td>
                                                </tr>
                                            </React.Fragment>
                                        );
                                    })}
                                    {stats.length === 0 && (
                                        <tr>
                                            <td colSpan={4} className="py-12 text-center text-xs font-medium text-slate-500 italic">
                                                Nenhum dado encontrado.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </GlassCard>
                </div>

                <div className="lg:col-span-1">
                    <GlassCard theme={theme} className="h-full flex flex-col">
                        <SectionTitle title="Evolução" subtitle="Últimas 30 movimentações" icon={TrendingUpIcon} theme={theme} />
                        <div className="flex-1 min-h-[300px]">
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={chartData}>
                                    <defs>
                                        <linearGradient id="colorBalHistory" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#00f3ff" stopOpacity={0.3}/>
                                            <stop offset="95%" stopColor="#00f3ff" stopOpacity={0}/>
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#ffffff05" vertical={false} />
                                    <XAxis 
                                        dataKey="date" 
                                        stroke="#ffffff20" 
                                        fontSize={8} 
                                        tickLine={false} 
                                        axisLine={false}
                                        tick={{ fill: '#64748b' }}
                                    />
                                    <YAxis 
                                        stroke="#ffffff20" 
                                        fontSize={8} 
                                        tickLine={false} 
                                        axisLine={false}
                                        tick={{ fill: '#64748b' }}
                                        tickFormatter={(val) => `${currencySymbol}${val}`}
                                    />
                                    <Tooltip 
                                        contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #ffffff10', borderRadius: '12px', fontSize: '10px' }}
                                        itemStyle={{ color: '#6366f1', fontWeight: 'bold' }}
                                    />
                                    <Area 
                                        type="monotone" 
                                        dataKey="balance" 
                                        stroke="#6366f1" 
                                        strokeWidth={2}
                                        fillOpacity={1} 
                                        fill="url(#colorBalHistory)" 
                                    />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </GlassCard>
                </div>
            </div>
        </div>
    );
};

const SorosCalculatorPanel: React.FC<any> = ({ theme, activeBrokerage }) => {
    const [initialValue, setInitialValue] = useState('10');
    const [payout, setPayout] = useState(String(activeBrokerage?.payoutPercentage ?? 80));
    const [levels, setLevels] = useState('3');
    const currencySymbol = activeBrokerage?.currency === 'USD' ? '$' : 'R$';
    const calculateSoros = () => {
        const val = parseFloat(initialValue) || 0;
        const p = (parseFloat(payout) || 0) / 100;
        const l = Math.min(10, parseInt(levels) || 0);
        const results = [];
        let currentEntry = val;
        for (let i = 1; i <= l; i++) {
            const profit = currentEntry * p;
            const total = currentEntry + profit;
            results.push({ level: i, entry: currentEntry, profit, total });
            currentEntry = total;
        }
        return results;
    };
    const results = calculateSoros();
    return (
        <div className="p-4 md:p-8 space-y-6 max-w-4xl mx-auto">
            <div><h2 className="text-xl lg:text-3xl font-black uppercase font-display">Calculadora de Soros<span className="text-electric">.</span></h2><p className={`text-[10px] lg:text-xs font-black uppercase tracking-[0.2em] ${theme.textMuted}`}>Planejamento de alavancagem progressiva.</p></div>
            <div className={`p-4 lg:p-8 rounded-2xl border ${theme.card} border-white/10 space-y-6`}>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
                    <div className="space-y-1"><label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Valor Inicial</label><input type="number" value={initialValue} onChange={e => setInitialValue(e.target.value)} className={`w-full h-12 px-4 rounded-xl border outline-none font-black text-sm uppercase ${theme.input} border-white/10 focus:border-electric`} /></div>
                    <div className="space-y-1">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Payout</label>
                        <div className="relative">
                            <input type="number" value={payout} onChange={e => setPayout(e.target.value)} className={`w-full h-12 px-4 pr-8 rounded-xl border outline-none font-black text-sm uppercase ${theme.input} border-white/10 focus:border-electric`} />
                            <span className="absolute right-4 top-1/2 -translate-y-1/2 opacity-30 font-black">%</span>
                        </div>
                    </div>
                    <div className="space-y-1"><label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Níveis</label><input type="number" value={levels} onChange={e => setLevels(e.target.value)} className={`w-full h-12 px-4 rounded-xl border outline-none font-black text-sm uppercase ${theme.input} border-white/10 focus:border-electric`} /></div>
                </div>
                <div className="space-y-2 lg:space-y-3">
                    {results.map(r => (
                        <div key={r.level} className="flex items-center justify-between p-3 lg:p-4 rounded-xl bg-slate-950/20 border border-white/10">
                            <div><p className="text-[8px] lg:text-[10px] font-black uppercase text-slate-500 tracking-widest">Nível {r.level}</p><p className="text-xs lg:text-sm font-black uppercase tracking-widest">Entrada: {currencySymbol} {formatMoney(r.entry)}</p></div>
                            <div className="text-right"><p className="text-[8px] lg:text-[10px] font-black uppercase text-[#00ff88] tracking-widest">Lucro Estimado</p><p className="text-xs lg:text-sm font-black text-[#00ff88] uppercase tracking-widest">+{currencySymbol} {formatMoney(r.profit)}</p></div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

const GoalsPanel: React.FC<any> = ({ theme, goals, setGoals, records, activeBrokerage }) => {
    const [newGoalName, setNewGoalName] = useState('');
    const [newGoalAmount, setNewGoalAmount] = useState('');
    const [newGoalType, setNewGoalType] = useState<'weekly' | 'monthly' | 'custom'>('monthly');
    const [newGoalDeadline, setNewGoalDeadline] = useState('');
    
    const currencySymbol = activeBrokerage?.currency === 'USD' ? '$' : 'R$';
    
    const addGoal = async () => {
        if (!newGoalName || !newGoalAmount || !activeBrokerage) return;
        if (newGoalType === 'custom' && !newGoalDeadline) return;
        
        const goal: Goal = { 
            id: crypto.randomUUID(), 
            brokerageId: activeBrokerage.id,
            name: newGoalName, 
            type: newGoalType, 
            targetAmount: parseFloat(newGoalAmount) || 0, 
            deadline: newGoalType === 'custom' ? newGoalDeadline : undefined,
            createdAt: Date.now() 
        };
        if (!await setGoals((previous: Goal[]) => [...previous, goal])) return;
        setNewGoalName('');
        setNewGoalAmount('');
        setNewGoalDeadline('');
    };
    
    const deleteGoal = (id: string) => setGoals((previous: Goal[]) => previous.filter(goal => goal.id !== id));
    
    const calculateProgress = (goal: Goal) => {
        const brokerageRecords = records.filter((r: any) => r.recordType === 'day' && r.brokerageId === activeBrokerage?.id);
        let relevantProfit = 0;
        let label = "Progresso";

        if (goal.type === 'monthly') {
            const currentMonthStr = getLocalMonthString();
            relevantProfit = brokerageRecords
                .filter((r: any) => r.id.startsWith(currentMonthStr))
                .reduce((acc: number, r: any) => acc + r.netProfitUSD, 0);
            label = "Progresso do Mês";
        } else if (goal.type === 'weekly') {
            const now = new Date();
            const day = now.getDay();
            const diff = now.getDate() - day + (day === 0 ? -6 : 1);
            const monday = new Date(now.setDate(diff));
            monday.setHours(0,0,0,0);
            const mondayStr = getLocalDateString(monday);
            
            relevantProfit = brokerageRecords
                .filter((r: any) => r.id >= mondayStr)
                .reduce((acc: number, r: any) => acc + r.netProfitUSD, 0);
            label = "Progresso da Semana";
        } else if (goal.type === 'custom' && goal.deadline) {
            const startStr = getLocalDateString(new Date(goal.createdAt || Date.now()));
            relevantProfit = brokerageRecords
                .filter((r: any) => r.id >= startStr && r.id <= goal.deadline!)
                .reduce((acc: number, r: any) => acc + r.netProfitUSD, 0);
            label = `Até ${new Date(goal.deadline + 'T12:00:00').toLocaleDateString('pt-BR')}`;
        }

        const percentage = goal.targetAmount > 0 ? (relevantProfit / goal.targetAmount) * 100 : 0;
        return { percentage, label, current: relevantProfit };
    };

    return (
        <div className="p-4 md:p-8 space-y-8 max-w-4xl mx-auto">
            <div className="flex flex-col md:flex-row md:justify-between items-start gap-4">
                <div>
                    <h2 className={`text-2xl lg:text-4xl font-black tracking-tight ${theme.text} uppercase font-display`}>Metas<span className="text-electric">.</span></h2>
                    <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${theme.textMuted}`}>Acompanhamento de objetivos a longo prazo.</p>
                </div>
            </div>

            <GlassCard theme={theme} className="rounded-2xl border-white/10">
                <SectionTitle title="Nova Meta" subtitle="Defina um novo objetivo financeiro" icon={TargetIcon} theme={theme} />
                <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Nome da Meta</label>
                            <input type="text" placeholder="Ex: Viagem, Carro..." value={newGoalName} onChange={e => setNewGoalName(e.target.value)} className={`w-full h-12 px-4 rounded-xl border focus:ring-1 focus:ring-electric outline-none font-black text-sm uppercase ${theme.input} border-white/10`} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Tipo</label>
                            <select value={newGoalType} onChange={e => setNewGoalType(e.target.value as any)} className={`w-full h-12 px-4 rounded-xl border focus:ring-1 focus:ring-electric outline-none font-black text-sm uppercase ${theme.input} border-white/10`}>
                                <option value="weekly">Semanal</option>
                                <option value="monthly">Mensal</option>
                                <option value="custom">Até certa data</option>
                            </select>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Valor Alvo ({currencySymbol})</label>
                            <input type="number" placeholder="0.00" value={newGoalAmount} onChange={e => setNewGoalAmount(e.target.value)} className={`w-full h-12 px-4 rounded-xl border focus:ring-1 focus:ring-electric outline-none font-black text-sm uppercase ${theme.input} border-white/10`} />
                        </div>
                        {newGoalType === 'custom' && (
                            <div className="space-y-1">
                                <label className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Data Limite</label>
                                <input type="date" value={newGoalDeadline} onChange={e => setNewGoalDeadline(e.target.value)} className={`w-full h-12 px-4 rounded-xl border focus:ring-1 focus:ring-electric outline-none font-black text-sm uppercase ${theme.input} border-white/10`} />
                            </div>
                        )}
                    </div>
                    <ActionButton variant="primary" className="w-full h-14 rounded-xl" onClick={addGoal} icon={PlusIcon}>
                        Adicionar Meta
                    </ActionButton>
                </div>
            </GlassCard>

            <div className="space-y-4">
                {goals.filter((g: Goal) => g.brokerageId === activeBrokerage?.id).map((goal: Goal) => {
                    const { percentage, label, current } = calculateProgress(goal);
                    const isCompleted = percentage >= 100;
                    return (
                        <GlassCard key={goal.id} theme={theme} className="animate-in fade-in duration-300">
                            <div className="flex justify-between items-start mb-6">
                                <div>
                                    <p className="text-[10px] font-black uppercase text-slate-500 mb-1 tracking-widest">{goal.name}</p>
                                    <h4 className="text-2xl font-black text-white font-display">{currencySymbol} {formatMoney(goal.targetAmount)}</h4>
                                    <p className="text-xs font-black uppercase text-slate-500 mt-1">Atual: <span className={isCompleted ? 'text-[#00ff88]' : 'text-electric'}>{currencySymbol} {formatMoney(current)}</span></p>
                                </div>
                                <button onClick={() => deleteGoal(goal.id)} className="p-2 hover:bg-red-500/10 rounded-lg transition-all text-red-500/50 hover:text-red-500 active:scale-90"><TrashIcon className="w-5 h-5" /></button>
                            </div>
                            
                            <div className="space-y-3">
                                <div className="flex justify-between text-[10px] font-black uppercase tracking-[0.2em]">
                                    <span className="text-slate-500">{label}</span>
                                    <span className={isCompleted ? 'text-[#00ff88]' : 'text-electric'}>{percentage.toFixed(1)}%</span>
                                </div>
                                <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden border border-white/10">
                                    <div className={`h-full transition-all duration-1000 ease-out ${isCompleted ? 'bg-[#00ff88] shadow-[0_0_15px_rgba(0,255,136,0.3)]' : 'bg-electric shadow-[0_0_15px_rgba(0,243,255,0.3)]'}`} style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }} />
                                </div>
                            </div>
                            
                            <div className="grid grid-cols-3 gap-4 pt-6 mt-6 border-t border-white/10">
                                <div className="text-center">
                                    <p className="text-[8px] font-black uppercase text-slate-500 mb-1 tracking-widest">Meta Diária</p>
                                    <p className="text-xs font-black text-electric uppercase tracking-widest">{currencySymbol} {formatMoney(goal.targetAmount / (goal.type === 'monthly' ? 22 : goal.type === 'weekly' ? 5 : 30))}</p>
                                </div>
                                <div className="text-center border-x border-white/10">
                                    <p className="text-[8px] font-black uppercase text-slate-500 mb-1 tracking-widest">Meta Semanal</p>
                                    <p className="text-xs font-black text-electric uppercase tracking-widest">{currencySymbol} {formatMoney(goal.type === 'weekly' ? goal.targetAmount : goal.targetAmount / (goal.type === 'monthly' ? 4 : 4))}</p>
                                </div>
                                <div className="text-center">
                                    <p className="text-[8px] font-black uppercase text-slate-500 mb-1 tracking-widest">Meta Mensal</p>
                                    <p className="text-xs font-black text-electric uppercase tracking-widest">{currencySymbol} {formatMoney(goal.type === 'monthly' ? goal.targetAmount : goal.targetAmount * (goal.type === 'weekly' ? 4 : 1))}</p>
                                </div>
                            </div>
                        </GlassCard>
                    );
                })}
                {goals.filter((g: Goal) => g.brokerageId === activeBrokerage?.id).length === 0 && (
                    <div className="py-20 text-center opacity-20">
                        <TargetIcon className="w-16 h-16 mx-auto mb-4" />
                        <p className="text-sm font-black uppercase tracking-[0.2em]">Nenhuma meta definida</p>
                    </div>
                )}
            </div>
        </div>
    );
};

const SettingsPanel: React.FC<any> = ({ theme, brokerage, setBrokerages, onReset, trashCount, onRestore, onSave, isDarkMode, setIsDarkMode, addTransaction, selectedDateString, setSelectedDate }) => {
    const [newBrokerageName, setNewBrokerageName] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [transAmount, setTransAmount] = useState('');
    const [transType, setTransType] = useState<'deposit' | 'withdrawal'>('deposit');
    const [isTransacting, setIsTransacting] = useState(false);
    
    const updateBrokerage = (field: keyof Brokerage, value: any) => {
        setBrokerages((prev: Brokerage[]) => prev.map((b) => b.id === brokerage.id ? { ...b, [field]: value } : b));
    };

    const handleManualSave = async () => {
        setIsSaving(true);
        try {
            if (!await onSave()) return;
            toast.success("Configurações salvas com sucesso!");
        } catch (err) {
            toast.error("Erro ao salvar configurações.");
        } finally {
            setTimeout(() => setIsSaving(false), 1000);
        }
    };

    const handleTransaction = async () => {
        const amount = Number(transAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
            toast.error("O valor da movimentação deve ser maior que zero.");
            return;
        }
        setIsTransacting(true);
        try {
            if (!await addTransaction(transType, amount)) return;
            setTransAmount('');
            toast.success(`${transType === 'deposit' ? 'Depósito' : 'Saque'} realizado com sucesso!`);
        } finally {
            setIsTransacting(false);
        }
    };

    const addNewBrokerage = () => {
        if (!newBrokerageName) return;
        const newB: Brokerage = {
            id: crypto.randomUUID(),
            name: newBrokerageName,
            initialBalance: 10,
            entryMode: 'percentage',
            entryValue: 10,
            payoutPercentage: 80,
            stopGainTrades: 3,
            stopLossTrades: 2,
            currency: 'USD',
            dailyGoalMode: 'percentage',
            dailyGoalValue: 3
        };
        setBrokerages((prev: Brokerage[]) => [...prev, newB]);
        setNewBrokerageName('');
    };

    const deleteBrokerage = (id: string) => {
        setBrokerages((prev: Brokerage[]) => prev.filter(b => b.id !== id));
    };

    return (
        <div className="p-4 md:p-8 space-y-8 max-w-4xl mx-auto">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h2 className={`text-2xl lg:text-4xl font-black tracking-tight ${theme.text} uppercase font-display`}>Configurações<span className="text-electric">.</span></h2>
                    <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${theme.textMuted}`}>Gestão de capital e limites de risco.</p>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                    <input 
                        type="text" 
                        placeholder="Nova Corretora" 
                        value={newBrokerageName}
                        onChange={e => setNewBrokerageName(e.target.value)}
                        className={`flex-1 h-12 px-4 rounded-xl border focus:ring-1 focus:ring-electric outline-none font-black text-xs uppercase ${theme.input} border-white/10`}
                    />
                    <ActionButton variant="primary" onClick={addNewBrokerage} icon={PlusIcon} className="rounded-xl">
                        Nova
                    </ActionButton>
                </div>
            </div>
            
            <GlassCard theme={theme} className="space-y-12">
                <section className="space-y-8">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <SectionTitle title={`Parâmetros de ${brokerage.name}`} subtitle="Configurações básicas" icon={LayoutGridIcon} theme={theme} />
                        <button onClick={() => deleteBrokerage(brokerage.id)} className="text-[#ef4444] text-[10px] font-black uppercase tracking-widest hover:underline active:scale-95 transition-all">Excluir Corretora</button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Nome da Corretora</label>
                            <input type="text" value={brokerage.name} onChange={e => updateBrokerage('name', e.target.value)} className={`w-full h-12 px-4 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Moeda</label>
                            <select value={brokerage.currency} onChange={e => updateBrokerage('currency', e.target.value as any)} className={`w-full h-12 px-4 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`}>
                                <option value="USD">Dólar ($)</option>
                                <option value="BRL">Real (R$)</option>
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Saldo Inicial</label>
                            <input type="number" value={brokerage.initialBalance} onChange={e => { const value = Number(e.target.value); if (Number.isFinite(value)) updateBrokerage('initialBalance', roundMoney(value)); }} className={`w-full h-12 px-4 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Payout Padrão</label>
                            <div className="relative">
                                <input type="number" min={0} max={100} step="any" value={brokerage.payoutPercentage} onChange={e => { const value = Number(e.target.value); if (Number.isFinite(value) && value >= 0 && value <= 100) updateBrokerage('payoutPercentage', value); }} className={`w-full h-12 px-4 pr-10 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`} />
                                <span className="absolute right-4 top-1/2 -translate-y-1/2 opacity-30 font-black">%</span>
                            </div>
                        </div>
                    </div>
                </section>
                <section className="space-y-8 pt-8 border-t border-white/5">
                    <SectionTitle title="Meta Diária" subtitle="Objetivo de lucro por dia" icon={TargetIcon} theme={theme} />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Modo da Meta</label>
                            <select 
                                value={brokerage.dailyGoalMode || 'percentage'} 
                                onChange={e => updateBrokerage('dailyGoalMode', e.target.value as any)} 
                                className={`w-full h-12 px-4 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`}
                            >
                                <option value="percentage">Porcentagem (%)</option>
                                <option value="fixed">Valor Fixo ({brokerage.currency === 'USD' ? '$' : 'R$'})</option>
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Valor da Meta</label>
                            <div className="relative">
                                <input 
                                    type="number" 
                                    value={brokerage.dailyGoalValue || 0} 
                                    onChange={e => updateBrokerage('dailyGoalValue', parseFloat(e.target.value) || 0)} 
                                    className={`w-full h-12 px-4 pr-10 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`} 
                                />
                                <span className="absolute right-4 top-1/2 -translate-y-1/2 opacity-30 font-black">
                                    {brokerage.dailyGoalMode === 'fixed' ? (brokerage.currency === 'USD' ? '$' : 'R$') : '%'}
                                </span>
                            </div>
                        </div>
                    </div>
                </section>

                <section className="space-y-8 pt-8 border-t border-white/5">
                    <SectionTitle title="Gerenciamento de Risco" subtitle="Limites de operações e entradas" icon={CheckCircleIcon} theme={theme} />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Modo de Entrada</label>
                            <select value={brokerage.entryMode} onChange={e => updateBrokerage('entryMode', e.target.value as any)} className={`w-full h-12 px-4 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`}>
                                <option value="percentage">Porcentagem (%)</option>
                                <option value="fixed">Valor Fixo ({brokerage.currency === 'USD' ? '$' : 'R$'})</option>
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Valor da Entrada</label>
                            <div className="relative">
                                <input type="number" value={brokerage.entryValue} onChange={e => updateBrokerage('entryValue', parseFloat(e.target.value) || 0)} className={`w-full h-12 px-4 pr-10 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`} />
                                <span className="absolute right-4 top-1/2 -translate-y-1/2 opacity-30 font-black">{brokerage.entryMode === 'fixed' ? (brokerage.currency === 'USD' ? '$' : 'R$') : '%'}</span>
                            </div>
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Stop Gain (Operações)</label>
                            <input type="number" value={brokerage.stopGainTrades} onChange={e => updateBrokerage('stopGainTrades', parseInt(e.target.value) || 0)} className={`w-full h-12 px-4 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`} />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[10px] font-black text-slate-500 uppercase ml-1">Stop Loss (Operações)</label>
                            <input type="number" value={brokerage.stopLossTrades} onChange={e => updateBrokerage('stopLossTrades', parseInt(e.target.value) || 0)} className={`w-full h-12 px-4 rounded-xl border focus:ring-2 focus:ring-[#6366f1]/50 outline-none font-bold text-sm ${theme.input}`} />
                        </div>
                    </div>
                </section>

                <section className="space-y-8 pt-8 border-t border-white/5">
                    <SectionTitle title="Parâmetros de VEX" subtitle="Movimentação de capital" icon={ArrowPathIcon} theme={theme} />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        <div className="space-y-4">
                            <div className="flex bg-white/5 p-1 rounded-xl border border-white/10">
                                <button 
                                    onClick={() => setTransType('deposit')}
                                    className={`flex-1 py-3 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${transType === 'deposit' ? 'bg-[#00ff88] text-charcoal shadow-lg' : 'text-slate-500 hover:text-slate-300'}`}
                                >
                                    Depósito
                                </button>
                                <button 
                                    onClick={() => setTransType('withdrawal')}
                                    className={`flex-1 py-3 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${transType === 'withdrawal' ? 'bg-[#ff4444] text-white shadow-lg' : 'text-slate-500 hover:text-slate-300'}`}
                                >
                                    Saque
                                </button>
                            </div>
                            <div className="space-y-1">
                                <label htmlFor="movement-date" className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Data da movimentação</label>
                                <input id="movement-date" type="date" value={selectedDateString}
                                    onChange={event => { if (event.target.value) setSelectedDate(new Date(event.target.value + 'T12:00:00')); }}
                                    className={`w-full h-12 px-4 rounded-xl border outline-none font-black text-sm ${theme.input} border-white/10`}
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-[10px] font-black text-slate-500 uppercase ml-1 tracking-widest">Valor ({brokerage.currency === 'USD' ? '$' : 'R$'})</label>
                                <input 
                                    type="number" 
                                    value={transAmount}
                                    onChange={(e) => setTransAmount(e.target.value)}
                                    className={`w-full h-12 px-4 rounded-xl border focus:ring-1 focus:ring-electric outline-none font-black text-sm uppercase ${theme.input} border-white/10`}
                                    placeholder="0,00"
                                />
                            </div>
                            <ActionButton 
                                variant="primary" 
                                className="w-full h-12 rounded-none" 
                                onClick={handleTransaction}
                                disabled={isTransacting}
                                icon={ArrowPathIcon}
                            >
                                Confirmar {transType === 'deposit' ? 'Depósito' : 'Saque'}
                            </ActionButton>
                        </div>
                        <div className="bg-white/5 rounded-2xl p-6 border border-white/10 flex flex-col justify-center items-center text-center">
                            <div className="w-12 h-12 rounded-xl bg-electric/10 flex items-center justify-center text-electric mb-4 border border-electric/20">
                                <ShieldCheckIcon className="w-6 h-6" />
                            </div>
                            <h4 className="text-[10px] font-black uppercase tracking-[0.2em] mb-2">Segurança VEX</h4>
                            <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest leading-relaxed">
                                Todas as movimentações são registradas no histórico para auditoria e controle de banca.
                            </p>
                        </div>
                    </div>
                </section>

                <div className="flex flex-col md:flex-row gap-4 pt-8 border-t border-white/5">
                    <ActionButton variant="primary" className="flex-1 h-14" onClick={handleManualSave} disabled={isSaving} icon={ArrowPathIcon}>
                        {isSaving ? 'Salvando...' : 'Salvar Configurações'}
                    </ActionButton>
                    <ActionButton variant="ghost" className="flex-1 h-14 text-[#ef4444] hover:bg-[#ef4444]/10" onClick={onReset} icon={TrashIcon}>
                        Resetar Todos os Dados
                    </ActionButton>
                </div>
            </GlassCard>

            <GlassCard theme={theme}>
                <SectionTitle title="Aparência" subtitle="Personalize sua interface" icon={SparklesIcon} theme={theme} />
                <div className="flex items-center justify-between p-4 rounded-none bg-white/5 border border-white/10">
                    <div className="flex items-center gap-3">
                        {isDarkMode ? <MoonIcon className="w-5 h-5 text-electric" /> : <SunIcon className="w-5 h-5 text-gold" />}
                        <span className="text-[10px] font-black uppercase tracking-widest">Modo Escuro</span>
                    </div>
                    <button 
                        onClick={() => setIsDarkMode(!isDarkMode)}
                        className={`w-12 h-6 rounded-full transition-all relative ${isDarkMode ? 'bg-electric' : 'bg-white/10 border border-white/10'}`}
                    >
                        <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${isDarkMode ? 'right-1' : 'left-1'}`} />
                    </button>
                </div>
            </GlassCard>

            {trashCount > 0 && (
                <GlassCard theme={theme} className="border-[#6366f1]/20 bg-[#6366f1]/5">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-[#6366f1]/20 flex items-center justify-center text-[#6366f1]">
                                <TrashIcon className="w-6 h-6" />
                            </div>
                            <div>
                                <h4 className="text-sm font-black uppercase tracking-widest">Lixeira</h4>
                                <p className="text-xs font-medium text-slate-500">{trashCount} itens excluídos recentemente.</p>
                            </div>
                        </div>
                        <ActionButton variant="primary" onClick={onRestore} icon={ArrowPathIcon}>
                            Restaurar Tudo
                        </ActionButton>
                    </div>
                </GlassCard>
            )}
        </div>
    );
};

const ManagementSheetPanel: React.FC<{
    theme: ReturnType<typeof useThemeClasses>;
    activeBrokerage: Brokerage;
    records: AppRecord[];
    selectedDate: Date;
    setSelectedDate: (date: Date) => void;
    isPrivacyMode: boolean;
}> = ({ theme, activeBrokerage, records, selectedDate, setSelectedDate, isPrivacyMode }) => {
    const currencySymbol = activeBrokerage.currency === 'USD' ? '$' : 'R$';
    const selectedDateKey = getLocalDateString(selectedDate);
    const selectedMonth = selectedDateKey.slice(0, 7);
    const [viewMode, setViewMode] = useState<'daily' | 'monthly'>('daily');
    const [quote, setQuote] = useState<Awaited<ReturnType<typeof fetchUSDBRLRate>> | null>(null);
    const [quoteError, setQuoteError] = useState(false);

    useEffect(() => {
        if (activeBrokerage.currency !== 'USD') return;
        const controller = new AbortController();
        setQuoteError(false);
        fetchUSDBRLRate(controller.signal).then(setQuote).catch(() => {
            if (!controller.signal.aborted) setQuoteError(true);
        });
        return () => controller.abort();
    }, [activeBrokerage.currency]);

    const brokerageRecords = records.filter(record => record.brokerageId === activeBrokerage.id);
    const monthRecords = brokerageRecords.filter(record => recordDate(record).startsWith(selectedMonth));
    const periodRecords = viewMode === 'daily' ? monthRecords.filter(record => recordDate(record) === selectedDateKey) : monthRecords;
    const trades = monthRecords.find((record): record is DailyRecord => record.recordType === 'day' && record.id === selectedDateKey)?.trades ?? [];
    const movements = periodRecords.filter((record): record is TransactionRecord => record.recordType !== 'day').sort(compareRecords);
    const [year, month] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const daysData = Array.from({ length: daysInMonth }, (_, index) => {
        const id = index + 1;
        const day = String(id).padStart(2, '0');
        const date = `${selectedMonth}-${day}`;
        const record = monthRecords.find((record): record is DailyRecord => record.recordType === 'day' && record.id === date);
        return { id, date, displayDate: `${day}/${selectedMonth.slice(5)}`, tradeCount: record?.trades.length ?? 0, result: record?.netProfitUSD ?? 0 };
    });

    const periodDays = periodRecords.filter((record): record is DailyRecord => record.recordType === 'day');
    const displayProfit = periodDays.reduce((sum, record) => sum + record.netProfitUSD, 0);
    const displayWins = periodDays.reduce((sum, record) => sum + record.winCount, 0);
    const displayLosses = periodDays.reduce((sum, record) => sum + record.lossCount, 0);
    const closingDate = viewMode === 'daily' ? selectedDateKey : daysData.at(-1)!.date;
    const closingBalance = balanceThrough(brokerageRecords, activeBrokerage, closingDate);
    const months = new Set([selectedMonth, ...brokerageRecords.map(record => recordDate(record).slice(0, 7))]);
    const today = new Date();
    for (let offset = 0; offset < 12; offset++) {
        months.add(getLocalMonthString(new Date(today.getFullYear(), today.getMonth() - offset, 1)));
    }

    return (
        <div className={`p-4 md:p-8 space-y-8 max-w-7xl mx-auto ${theme.text} text-[11px]`}>
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-[#6366f1]/20 flex items-center justify-center text-[#6366f1]">
                        <DocumentTextIcon className="w-6 h-6" />
                    </div>
                    <div>
                        <h2 className={`text-2xl lg:text-3xl font-black tracking-tight ${theme.text}`}>Planilha de Gerenciamento</h2>
                        <p className={`text-xs font-medium ${theme.textMuted}`}>{activeBrokerage.name} • {selectedMonth}</p>
                        {!isPrivacyMode && <p className={`text-xs mt-1 ${theme.textMuted}`}>
                            Saldo {viewMode === 'daily' ? 'do dia' : 'do mês'} {currencySymbol} {formatMoney(closingBalance)}
                            {activeBrokerage.currency === 'USD' && quote && !quoteError && ` · ≈ R$ ${formatMoney(closingBalance * quote.rate)} (PTAX ${new Date(quote.date + 'T12:00:00').toLocaleDateString('pt-BR')}${quote.stale ? ', última disponível' : ''})`}
                            {activeBrokerage.currency === 'USD' && quoteError && ' · PTAX indisponível'}
                        </p>}
                    </div>
                </div>
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 w-full">
                    <div className="flex flex-wrap gap-3 items-end">
                        <div className="flex flex-col min-w-[140px]">
                            <label className="text-[10px] font-black uppercase text-slate-500 ml-1 mb-1 tracking-widest">Dia Selecionado</label>
                            <input 
                                type="date" 
                                value={getLocalDateString(selectedDate)} 
                                onChange={event => { if (event.target.value) setSelectedDate(new Date(event.target.value + 'T12:00:00')); }}
                                className={`w-full px-4 py-2 rounded-xl font-bold text-xs outline-none focus:ring-2 focus:ring-[#6366f1]/50 ${theme.input}`}
                            />
                        </div>
                        <div className="flex flex-col min-w-[140px]">
                            <label className="text-[10px] font-black uppercase text-slate-500 ml-1 mb-1 tracking-widest">Mês Referência</label>
                            <select 
                                value={selectedMonth}
                                onChange={event => setSelectedDate(new Date(event.target.value + '-01T12:00:00'))}
                                className={`w-full px-4 py-2 rounded-xl font-bold text-xs outline-none focus:ring-2 focus:ring-[#6366f1]/50 ${theme.input}`}
                            >
                                {[...months].sort().reverse().map(m => (
                                    <option key={m} value={m}>{m}</option>
                                ))}
                            </select>
                        </div>
                        <div className="flex flex-col">
                            <label className="text-[10px] font-black uppercase text-slate-500 ml-1 mb-1 tracking-widest">Visualização</label>
                            <div className="flex bg-white/5 p-1 rounded-xl border border-white/10">
                                <button 
                                    onClick={() => setViewMode('daily')}
                                    className={`px-4 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all ${viewMode === 'daily' ? 'bg-[#6366f1] text-white shadow-lg' : 'text-slate-500 hover:text-slate-300'}`}
                                >
                                    Diária
                                </button>
                                <button 
                                    onClick={() => setViewMode('monthly')}
                                    className={`px-4 py-1.5 text-[10px] font-black uppercase rounded-lg transition-all ${viewMode === 'monthly' ? 'bg-[#6366f1] text-white shadow-lg' : 'text-slate-500 hover:text-slate-300'}`}
                                >
                                    Mensal
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2 items-end">
                        <div className="hidden sm:flex items-center gap-2 px-4 py-2 bg-white/5 rounded-xl border border-white/10">
                            <div className="flex flex-col items-center border-r border-white/10 pr-3">
                                <span className="text-[7px] font-black uppercase text-slate-500 tracking-widest">Placar</span>
                                <span className="text-[10px] font-black"><span className="text-green-500">{displayWins}</span>/<span className="text-red-500">{displayLosses}</span></span>
                            </div>
                            <div className="flex flex-col items-center border-r border-white/10 px-3">
                                <span className="text-[7px] font-black uppercase text-slate-500 tracking-widest">Resultado</span>
                                <span className={`text-[10px] font-black ${displayProfit >= 0 ? 'text-green-500' : 'text-red-500'}`}>{displayProfit >= 0 ? '+' : '-'}{currencySymbol}{formatMoney(Math.abs(displayProfit))}</span>
                            </div>
                            <div className="flex flex-col items-center pl-3">
                                <span className="text-[7px] font-black uppercase text-slate-500 tracking-widest">Assert.</span>
                                <span className="text-[10px] font-black text-[#6366f1]">{((displayWins / (displayWins + displayLosses || 1)) * 100).toFixed(1)}%</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className="space-y-6">
                {/* GESTÃO TABLE */}
                <div className="w-full space-y-6">
                    <GlassCard theme={theme} className="flex flex-col h-full">
                        <SectionTitle 
                            title={viewMode === 'daily' ? 'Gestão Diária' : 'Gestão Mensal'} 
                            subtitle="Acompanhamento detalhado" 
                            icon={viewMode === 'daily' ? ListBulletIcon : CalendarIcon} 
                            theme={theme} 
                        />
                        
                        <div className="overflow-x-auto custom-scrollbar flex-1">
                            {viewMode === 'monthly' ? (
                                <table className="w-full min-w-[500px]">
                                    <thead>
                                        <tr className="border-b border-white/5">
                                            <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">RF</th>
                                            <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Data</th>
                                            <th className="text-center py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Entradas</th>
                                            <th className="text-right py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Lucro/Prej</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {daysData.map(d => {
                                            const isSelected = selectedDateKey === d.date;
                                            return (
                                                <tr 
                                                    key={d.id} 
                                                    className={`group hover:bg-white/5 transition-colors cursor-pointer ${isSelected ? 'bg-[#6366f1]/10' : ''}`}
                                                    onClick={() => setSelectedDate(new Date(d.date + 'T12:00:00'))}
                                                >
                                                    <td className="py-4">
                                                        <div className={`w-6 h-6 rounded-md flex items-center justify-center text-[10px] font-black ${isSelected ? 'bg-[#6366f1] text-white' : 'bg-white/5 text-slate-400'}`}>
                                                            {d.id}
                                                        </div>
                                                    </td>
                                                    <td className="py-4 text-xs font-bold text-slate-400">{d.displayDate}</td>
                                                    <td className="py-4 text-center text-xs font-black text-slate-300">{d.tradeCount || 0}</td>
                                                    <td className={`py-4 text-right text-sm font-black ${d.result > 0 ? 'text-[#22c55e]' : d.result < 0 ? 'text-[#ef4444]' : 'text-slate-500'}`}>
                                                        {d.result !== 0 ? (d.result > 0 ? '+' : '-') : ''}{currencySymbol} {formatMoney(Math.abs(d.result))}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            ) : (
                                <table className="w-full min-w-[500px]">
                                    <thead>
                                        <tr className="border-b border-white/5">
                                            <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Entrada</th>
                                            <th className="text-left py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Hora</th>
                                            <th className="text-center py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Payout</th>
                                            <th className="text-center py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Resultado</th>
                                            <th className="text-right py-4 text-[10px] font-black uppercase tracking-widest text-slate-500">Lucro/Prej</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {trades.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={5} className="py-20 text-center text-xs font-medium text-slate-500 italic">
                                                            Nenhuma operação registrada para este dia.
                                                        </td>
                                                    </tr>
                                                ) : trades.map((t, idx) => {
                                                const profit = tradeProfit(t);
                                                return (
                                                    <tr key={t.id || idx} className="group hover:bg-white/5 transition-colors">
                                                        <td className="py-4">
                                                            <div className="w-6 h-6 rounded-md bg-white/5 flex items-center justify-center text-[10px] font-black text-slate-400">
                                                                {idx + 1}
                                                            </div>
                                                        </td>
                                                        <td className="py-4 text-xs font-bold text-slate-400">
                                                            {t.timestamp ? new Date(t.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '-'}
                                                        </td>
                                                        <td className="py-4 text-center text-xs font-black text-slate-300">
                                                            {t.payoutPercentage}%
                                                        </td>
                                                        <td className="py-4 text-center">
                                                            <span className={`px-2 py-1 rounded-md text-[8px] font-black uppercase tracking-widest ${
                                                                t.result === 'win' 
                                                                    ? 'bg-[#22c55e]/10 text-[#22c55e] border border-[#22c55e]/20' 
                                                                    : 'bg-[#ef4444]/10 text-[#ef4444] border border-[#ef4444]/20'
                                                            }`}>
                                                                {t.result}
                                                            </span>
                                                        </td>
                                                        <td className={`py-4 text-right text-sm font-black ${profit > 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
                                                            {profit > 0 ? '+' : '-'}{currencySymbol} {formatMoney(Math.abs(profit))}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                    </tbody>
                                </table>
                            )}
                        </div>
                        {movements.length > 0 && (
                            <div className="overflow-x-auto custom-scrollbar mt-6">
                                <SectionTitle title="Movimentações" icon={ListBulletIcon} theme={theme} />
                                <table className="w-full min-w-[340px]">
                                    <thead>
                                        <tr className="border-b border-white/5 text-[10px] uppercase text-slate-500">
                                            <th className="text-left py-3">Data</th>
                                            <th className="text-left py-3">Tipo</th>
                                            <th className="text-right py-3">Valor</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {movements.map(record => (
                                            <tr key={record.id} className="text-xs font-bold">
                                                <td className="py-3 text-slate-400">{new Date(record.date + 'T12:00:00').toLocaleDateString('pt-BR')}</td>
                                                <td className="py-3 text-slate-400">{record.recordType === 'deposit' ? 'Depósito' : 'Saque'}</td>
                                                <td className={`py-3 text-right ${record.recordType === 'deposit' ? 'text-green-500' : 'text-red-500'}`}>
                                                    {record.recordType === 'deposit' ? '+' : '-'}{currencySymbol} {formatMoney(record.amountUSD)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </GlassCard>
                </div>
            </div>
        </div>
    );
};

export default App;
