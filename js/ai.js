// Bitcoin Smart HODL Buy Signal - AI Integration

import { API_ENDPOINTS, STORAGE_KEYS, FALLBACK_AI_MODELS, DEFAULT_AI_MODEL } from './config.js';

/**
 * Get stored API key
 */
export function getApiKey() {
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.API_KEY);
        return stored ? atob(stored) : null;
    } catch {
        return null;
    }
}

/**
 * Save API key
 */
export function saveApiKey(apiKey) {
    localStorage.setItem(STORAGE_KEYS.API_KEY, btoa(apiKey));
}

/**
 * Get selected AI model
 */
export function getSelectedModel() {
    return localStorage.getItem(STORAGE_KEYS.AI_MODEL) || DEFAULT_AI_MODEL;
}

/**
 * Save selected AI model
 */
export function saveSelectedModel(modelId) {
    localStorage.setItem(STORAGE_KEYS.AI_MODEL, modelId);
}

/**
 * Fetch available models from OpenRouter API
 */
export async function fetchAvailableModels() {
    try {
        const response = await fetch(API_ENDPOINTS.OPENROUTER_MODELS);
        
        if (!response.ok) {
            throw new Error('Failed to fetch models');
        }

        const data = await response.json();
        
        // Transform API response to our format
        const models = data.data
            .filter(model => {
                // Filter for chat/instruct models that are likely good for analysis
                const name = model.name.toLowerCase();
                const id = model.id.toLowerCase();
                return (
                    !id.includes('free') && // Skip free variants
                    !id.includes('online') && // Skip online-only models
                    (id.includes('claude') ||
                     id.includes('gpt') ||
                     id.includes('gemini') ||
                     id.includes('llama') ||
                     id.includes('mistral') ||
                     id.includes('command') ||
                     id.includes('deepseek') ||
                     id.includes('qwen'))
                );
            })
            .map(model => {
                // Extract provider from model ID
                const provider = model.id.split('/')[0];
                const providerName = provider.charAt(0).toUpperCase() + provider.slice(1);
                
                // Mark recommended models
                const recommended = model.id === DEFAULT_AI_MODEL;
                
                return {
                    id: model.id,
                    name: model.name,
                    provider: providerName,
                    recommended: recommended,
                    pricing: model.pricing,
                    context_length: model.context_length
                };
            })
            .sort((a, b) => {
                // Sort by provider, then by name
                if (a.provider !== b.provider) {
                    return a.provider.localeCompare(b.provider);
                }
                return a.name.localeCompare(b.name);
            });

        return models.length > 0 ? models : FALLBACK_AI_MODELS;
    } catch (error) {
        console.error('Error fetching models from OpenRouter:', error);
        return FALLBACK_AI_MODELS;
    }
}

/**
 * Get AI analysis from OpenRouter
 */
export async function getAIAnalysis(appState) {
    const apiKey = getApiKey();
    
    if (!apiKey) {
        throw new Error('Please enter your OpenRouter API key first');
    }

    // Prepare comprehensive data for AI analysis
    const analysisData = {
        currentData: {
            btcPrice: appState.indicators.btcPrice,
            sma50: appState.indicators.sma50,
            fearAndGreed: appState.indicators.fearAndGreed,
            rsi: appState.indicators.rsi,
            macdHistogram: appState.indicators.macdHistogram,
            bollingerPosition: appState.indicators.bollingerPosition,
            mempoolCongestion: appState.indicators.mempoolCongestion,
            networkActivity: appState.indicators.networkActivity,
            volume24h: appState.indicators.volume24h,
            feeRate: appState.indicators.feeRate,
            unconfirmedTx: appState.indicators.unconfirmedTx
        },
        scores: {
            final: appState.score.final,
            momentum: appState.score.momentum,
            trend: appState.score.trend,
            sentiment: appState.score.sentiment,
            onchain: appState.score.onchain,
            confidence: appState.score.confidence
        },
        riskTolerance: appState.aggressiveness,
        dataStatus: appState.dataStatus
    };

    // Create comprehensive prompt for AI
    const prompt = `You are an expert Bitcoin trading analyst. Analyze the following Bitcoin market data and provide a professional trading recommendation.

CURRENT MARKET DATA:
- BTC Price: $${analysisData.currentData.btcPrice?.toLocaleString() || 'N/A'}
- 50-Day SMA: $${analysisData.currentData.sma50?.toLocaleString() || 'N/A'}
- Fear & Greed Index: ${analysisData.currentData.fearAndGreed || 'N/A'} (0-100, lower = more fear)
- RSI (14-day): ${analysisData.currentData.rsi?.toFixed(2) || 'N/A'}
- MACD Histogram: ${analysisData.currentData.macdHistogram?.toFixed(2) || 'N/A'} (positive = bullish, negative = bearish)
- Bollinger Band Position: ${analysisData.currentData.bollingerPosition?.toFixed(1) || 'N/A'}% (0-100, lower = oversold)
- Mempool Congestion: ${analysisData.currentData.mempoolCongestion?.toFixed(0) || 'N/A'}/100 (higher = less congestion)
- Network Activity: ${analysisData.currentData.networkActivity?.toLocaleString() || 'N/A'} transactions/24h
- 24h Volume: $${(analysisData.currentData.volume24h / 1000000000)?.toFixed(1) || 'N/A'}B
- Transaction Fees: ${analysisData.currentData.feeRate || 'N/A'} sat/vB

ALGORITHM SCORES:
- Final Score: ${analysisData.scores.final}/100
- Momentum Score: ${analysisData.scores.momentum?.toFixed(1)}/25
- Trend Score: ${analysisData.scores.trend?.toFixed(1)}/25
- Sentiment Score: ${analysisData.scores.sentiment?.toFixed(1)}/25
- On-Chain Score: ${analysisData.scores.onchain?.toFixed(1)}/25
- Data Confidence: ${analysisData.scores.confidence}%

USER RISK TOLERANCE: ${analysisData.riskTolerance}

Please provide:
1. RECOMMENDATION: One of "Strong Buy", "Buy", "Hold", "Sell", or "Strong Sell"
2. CONFIDENCE: Your confidence level as a percentage (0-100%)
3. RISK_LEVEL: "Low", "Medium", or "High"
4. TIMEFRAME: Recommended investment timeframe (e.g., "1-3 months", "3-6 months", "Long-term (1+ year)")
5. REASONING: A clear, concise explanation (2-4 sentences) of your recommendation based on the data

Format your response EXACTLY as:
RECOMMENDATION: [your recommendation]
CONFIDENCE: [percentage]%
RISK_LEVEL: [risk level]
TIMEFRAME: [timeframe]
REASONING: [your reasoning]

Important: Base your analysis on the actual data provided. Consider technical indicators, market sentiment, and on-chain metrics holistically.`;

    try {
        const response = await fetch(API_ENDPOINTS.OPENROUTER, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'HTTP-Referer': window.location.origin,
                'X-Title': 'Bitcoin Smart HODL Buy Signal'
            },
            body: JSON.stringify({
                model: getSelectedModel(),
                messages: [
                    {
                        role: 'user',
                        content: prompt
                    }
                ],
                temperature: 0.7,
                max_tokens: 1000
            })
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error?.message || 'OpenRouter API error');
        }

        const data = await response.json();
        const aiResponse = data.choices[0].message.content;

        // Parse AI response
        return parseAIResponse(aiResponse);

    } catch (error) {
        console.error('AI Analysis error:', error);
        throw error;
    }
}

/**
 * Parse AI response into structured data
 */
function parseAIResponse(responseText) {
    const lines = responseText.split('\n');
    const result = {
        recommendation: '',
        confidence: '',
        riskLevel: '',
        timeframe: '',
        reasoning: ''
    };

    let inReasoning = false;
    let reasoningText = [];

    for (const line of lines) {
        if (line.startsWith('RECOMMENDATION:')) {
            result.recommendation = line.replace('RECOMMENDATION:', '').trim();
        } else if (line.startsWith('CONFIDENCE:')) {
            result.confidence = line.replace('CONFIDENCE:', '').trim();
        } else if (line.startsWith('RISK_LEVEL:')) {
            result.riskLevel = line.replace('RISK_LEVEL:', '').trim();
        } else if (line.startsWith('TIMEFRAME:')) {
            result.timeframe = line.replace('TIMEFRAME:', '').trim();
        } else if (line.startsWith('REASONING:')) {
            inReasoning = true;
            reasoningText.push(line.replace('REASONING:', '').trim());
        } else if (inReasoning && line.trim()) {
            reasoningText.push(line.trim());
        }
    }

    result.reasoning = reasoningText.join(' ').trim();

    return result;
}

/**
 * Display AI analysis results
 */
export function displayAIAnalysis(analysis) {
    const container = document.getElementById('ai-analysis-container');
    const recommendation = document.getElementById('ai-recommendation');
    const reasoning = document.getElementById('ai-reasoning');
    const confidence = document.getElementById('ai-confidence');
    const risk = document.getElementById('ai-risk');
    const timeframe = document.getElementById('ai-timeframe');

    // Set recommendation with color coding
    recommendation.textContent = analysis.recommendation;
    recommendation.className = 'text-lg font-bold mb-2';
    
    if (analysis.recommendation.toLowerCase().includes('strong buy') || analysis.recommendation.toLowerCase().includes('buy')) {
        recommendation.classList.add('text-green-500');
    } else if (analysis.recommendation.toLowerCase().includes('sell')) {
        recommendation.classList.add('text-red-500');
    } else {
        recommendation.classList.add('text-yellow-500');
    }

    // Set other fields
    reasoning.textContent = analysis.reasoning;
    confidence.textContent = analysis.confidence;
    risk.textContent = analysis.riskLevel;
    timeframe.textContent = analysis.timeframe;

    // Show container
    container.classList.remove('hidden');
}

/**
 * Show loading state
 */
export function showAILoading() {
    document.getElementById('ai-analysis-container').classList.add('hidden');
    document.getElementById('ai-error').classList.add('hidden');
    document.getElementById('ai-loading').classList.remove('hidden');
}

/**
 * Hide loading state
 */
export function hideAILoading() {
    document.getElementById('ai-loading').classList.add('hidden');
}

/**
 * Show error
 */
export function showAIError(message) {
    const errorEl = document.getElementById('ai-error');
    errorEl.querySelector('p').textContent = message;
    errorEl.classList.remove('hidden');
}

/**
 * Hide error
 */
export function hideAIError() {
    document.getElementById('ai-error').classList.add('hidden');
}