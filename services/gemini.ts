import type { AIAnalysisResult } from '../types.ts';

const textFields = ['asset', 'reasoning', 'expiration', 'precision', 'volume', 'timeframe'] as const;

export async function analyzeChart(apiKey: string, image: string, timeString: string, consume: () => Promise<boolean>) {
    const prompt = `HORÁRIO ATUAL: ${timeString}.
    VOCÊ É UM ROBÔ AGRESSIVO DE SINAIS (M1).
    Sua tarefa é encontrar uma entrada de COMPRA (CALL) ou VENDA (PUT) AGORA.

    Analise o gráfico:
    1. TENDÊNCIA: Identifique a direção imediata.
    2. VELAS: Procure por força (velas grandes) ou exaustão (pavios longos).
    3. SUPORTE/RESISTÊNCIA: Onde o preço vai bater e voltar ou romper?

    REGRA DE OURO: Você DEVE fornecer um sinal de CALL ou PUT.
    Não hesite. Se houver o mínimo de tendência ou padrão, escolha CALL ou PUT.

    Retorne um JSON com:
    1. asset: Par de moedas.
    2. recommendation: CALL ou PUT.
    3. confidence: 0-100.
    4. reasoning: Justificativa técnica rápida.
    5. expiration: M1.
    6. trend: ALTA ou BAIXA.
    7. precision: ALTA ou MEDIA.
    8. volume: ALTO ou MEDIO.
    9. timeframe: M1.
    10. candleRemainingSeconds: Segundos para fechar a vela atual.`;

    const config = {
        systemInstruction: { parts: [{ text: "Você é um especialista em escalpamento agressivo em M1. Sua função é dar sinais constantes de CALL ou PUT. Não tenha medo de errar, foque em encontrar a direção provável da próxima vela. Se o gráfico tem uma leve inclinação para cima, dê CALL. Se tem uma leve inclinação para baixo, dê PUT. NUNCA recomende aguardar. Retorne APENAS JSON." }] },
        temperature: 0.8,
        responseMimeType: "application/json",
        responseSchema: {
            type: "OBJECT",
            properties: {
                asset: { type: "STRING" },
                recommendation: { type: "STRING", enum: ['CALL', 'PUT'] },
                confidence: { type: "NUMBER" },
                reasoning: { type: "STRING" },
                expiration: { type: "STRING" },
                trend: { type: "STRING", enum: ['ALTA', 'BAIXA'] },
                precision: { type: "STRING" },
                volume: { type: "STRING" },
                timeframe: { type: "STRING" },
                candleRemainingSeconds: { type: "NUMBER" }
            },
            required: ['asset', 'recommendation', 'confidence', 'reasoning', 'expiration', 'trend', 'precision', 'volume', 'timeframe', 'candleRemainingSeconds']
        }
    };

    const { systemInstruction, ...generationConfig } = config;
    for (const model of ['gemini-3-flash-preview', 'gemini-3.1-pro-preview']) {
        if (!await consume()) return null;
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            signal: AbortSignal.timeout(12_000),
            body: JSON.stringify({
                systemInstruction,
                contents: [{ parts: [{ inlineData: { mimeType: 'image/jpeg', data: image } }, { text: prompt }] }],
                generationConfig: { ...generationConfig, maxOutputTokens: 2048 }
            })
        });
        if (!response.ok) {
            if (model === 'gemini-3-flash-preview' && [404, 429, 500, 503].includes(response.status)) {
                await response.body?.cancel();
                continue;
            }
            throw new Error(`Gemini HTTP ${response.status}`);
        }

        const data = await response.json();
        const parts = data.candidates?.[0]?.content?.parts as { text?: string; thought?: boolean }[] | undefined;
        const result = JSON.parse(parts?.filter(part => !part.thought).map(part => part.text ?? '').join('') || 'null');
        if (!result || !textFields.every(key => typeof result[key] === 'string') ||
            !['CALL', 'PUT'].includes(result.recommendation) || !['ALTA', 'BAIXA'].includes(result.trend) ||
            !Number.isFinite(result.confidence) || result.confidence < 0 || result.confidence > 100 ||
            !Number.isFinite(result.candleRemainingSeconds) || result.candleRemainingSeconds < 0 || result.candleRemainingSeconds > 60) {
            throw new Error('Resposta Gemini inválida');
        }
        return {
            ...Object.fromEntries(textFields.map(key => [key, result[key]])),
            recommendation: result.recommendation, trend: result.trend,
            confidence: result.confidence, candleRemainingSeconds: result.candleRemainingSeconds
        } as Omit<AIAnalysisResult, 'entryTime' | 'entryAt'>;
    }
    throw new Error('Gemini indisponível');
}
