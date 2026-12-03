// Bitcoin Smart HODL Buy Signal - AI Integration

import { API_ENDPOINTS, STORAGE_KEYS, FALLBACK_AI_MODELS, DEFAULT_AI_MODEL } from './config.js';
import { fetchWithTimeout } from './utils.js';

const AI_TIMEOUT_MS = 60000;

/**
 * Get stored API key.
 *
 * NOTE: the key is base64-encoded in localStorage. That is obfuscation, not
 * encryption: any script running on this origin, or anyone with access to
 * the browser profile, can read it. Use a key with a spending limit.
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
 * Remove the stored API key
 */
export function clearApiKey() {
    localStorage.removeItem(STORAGE_KEYS.API_KEY);
}

/**
 * Basic shape check for an OpenRouter key. Returns an error message, or
 * null when the key looks valid.
 */
export function validateApiKey(apiKey) {
    if (!apiKey) return 'Please enter an API key.';
    if (!apiKey.startsWith('sk-or-')) return 'OpenRouter keys start with "sk-or-".';
    if (/\s/.test(apiKey)) return 'The key contains spaces. Paste it again.';
    return null;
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

const MODEL_FAMILIES = ['claude', 'gpt', 'gemini', 'llama', 'mistral', 'command', 'deepseek', 'qwen'];

/**
 * Reduce OpenRouter's model list to chat models worth offering.
 * Exported for tests.
 */
export function filterModels(apiModels) {
    return (apiModels || [])
        .filter(model => {
            const id = String(model?.id || '').toLowerCase();
            return (
                id.includes('/') &&
                !id.includes(':') &&          // skip :free / :batch / :tee variants
                !id.includes('online') &&     // skip online-only models
                !id.includes('image') &&      // skip image-generation models
                MODEL_FAMILIES.some(f => id.includes(f))
            );
        })
        .map(model => {
            const provider = model.id.split('/')[0];
            const providerName = provider.charAt(0).toUpperCase() + provider.slice(1);
            return {
                id: model.id,
                name: model.name || model.id,
                provider: providerName,
                recommended: model.id === DEFAULT_AI_MODEL,
                pricing: model.pricing,
                context_length: model.context_length
            };
        })
        .sort((a, b) => a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name));
}

/**
 * Fetch available models from OpenRouter API
 */
export async function fetchAvailableModels() {
    try {
        const response = await fetchWithTimeout(API_ENDPOINTS.OPENROUTER_MODELS, {}, 15000);
        if (!response.ok) {
            throw new Error(`Failed to fetch models (HTTP ${response.status})`);
        }
        const data = await response.json();
        const models = filterModels(data?.data);
        return models.length > 0 ? models : FALLBACK_AI_MODELS;
    } catch (error) {
        console.error('Error fetching models from OpenRouter:', error);
        return FALLBACK_AI_MODELS;
    }
}

const fmt = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : 'N/A';
const fmtInt = value => Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : 'N/A';

/**
 * Build the analysis prompt from the current dashboard state.
 * Exported for tests.
 */
export function buildAnalysisPrompt(appState) {
    const ind = appState.indicators;
    const sc = appState.score;
    const volumeB = Number.isFinite(ind.volume24h) ? `$${(ind.volume24h / 1e9).toFixed(1)}B` : 'N/A';

    return `Analyze the following Bitcoin market data and provide a trading recommendation.

CURRENT MARKET DATA:
- BTC Price: ${Number.isFinite(ind.btcPrice) ? '$' + fmtInt(ind.btcPrice) : 'N/A'}
- 50-Day SMA: ${Number.isFinite(ind.sma50) ? '$' + fmtInt(ind.sma50) : 'N/A'}
- Fear & Greed Index: ${fmtInt(ind.fearAndGreed)} (0-100, lower = more fear)
- RSI (14-day): ${fmt(ind.rsi)}
- MACD Histogram: ${fmt(ind.macdHistogram)} (positive = bullish, negative = bearish)
- Bollinger Band Position: ${fmt(ind.bollingerPosition, 1)}% (0-100, lower = oversold)
- Mempool Congestion: ${fmt(ind.mempoolCongestion, 0)}/100 (higher = less congestion)
- Network Activity: ${fmtInt(ind.networkActivity)} transactions/24h
- 24h Volume: ${volumeB}
- Transaction Fees: ${fmtInt(ind.feeRate)} sat/vB

ALGORITHM SCORES:
- Final Score: ${fmtInt(sc.final)}/100
- Momentum Score: ${fmt(sc.momentum, 1)}/25
- Trend Score: ${fmt(sc.trend, 1)}/25
- Sentiment Score: ${fmt(sc.sentiment, 1)}/25
- On-Chain Score: ${fmt(sc.onchain, 1)}/25
- Data Confidence: ${fmtInt(sc.confidence)}%

USER RISK TOLERANCE: ${appState.aggressiveness}

Respond in plain text (no markdown) using EXACTLY this format:
RECOMMENDATION: one of Strong Buy, Buy, Hold, Sell, Strong Sell
CONFIDENCE: a percentage, e.g. 65%
RISK_LEVEL: Low, Medium or High
TIMEFRAME: e.g. 1-3 months, 3-6 months, Long-term (1+ year)
REASONING: 2-4 sentences explaining the recommendation from the data above

Base the analysis only on the data provided. Treat N/A values as missing.`;
}

/**
 * Get AI analysis from OpenRouter
 */
export async function getAIAnalysis(appState) {
    const apiKey = getApiKey();

    if (!apiKey) {
        throw new Error('Please enter your OpenRouter API key first');
    }
    if (!Number.isFinite(appState.indicators.btcPrice)) {
        throw new Error('Market data has not loaded yet. Refresh and try again.');
    }

    const model = getSelectedModel();
    const response = await fetchWithTimeout(API_ENDPOINTS.OPENROUTER, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': window.location.origin,
            'X-Title': 'Bitcoin Smart HODL Buy Signal'
        },
        body: JSON.stringify({
            model,
            messages: [
                {
                    role: 'system',
                    content: 'You are a careful Bitcoin market analyst. You give balanced, data-driven assessments and never promise returns.'
                },
                { role: 'user', content: buildAnalysisPrompt(appState) }
            ],
            temperature: 0.3,
            max_tokens: 1000
        })
    }, AI_TIMEOUT_MS);

    let data = null;
    try {
        data = await response.json();
    } catch { /* non-JSON body (proxy error page, etc.) */ }

    if (!response.ok) {
        const detail = data?.error?.message || `HTTP ${response.status}`;
        if (response.status === 401) throw new Error(`OpenRouter rejected the API key (${detail}).`);
        if (response.status === 402) throw new Error(`OpenRouter account is out of credits (${detail}).`);
        if (response.status === 404) throw new Error(`Model "${model}" is not available on OpenRouter. Pick another model.`);
        throw new Error(`OpenRouter API error: ${detail}`);
    }

    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
        throw new Error(data?.error?.message || 'The model returned an empty response. Try again or pick another model.');
    }

    return parseAIResponse(content);
}

const FIELD_PATTERN = /^\s*(?:[-*#>\s]*)\**\s*(RECOMMENDATION|CONFIDENCE|RISK[_ ]LEVEL|TIMEFRAME|REASONING)\s*\**\s*:\s*\**\s*(.*)$/i;

/**
 * Parse AI response into structured data. Tolerates markdown decoration
 * ("**RECOMMENDATION:** Buy", "- Confidence: 70%") that many models add;
 * the old parser only matched lines starting with the bare uppercase label.
 * Exported for tests.
 */
export function parseAIResponse(responseText) {
    const result = {
        recommendation: '',
        confidence: '',
        riskLevel: '',
        timeframe: '',
        reasoning: ''
    };

    const reasoningText = [];
    let inReasoning = false;
    // Strip bold markers and a wrapping [placeholder] bracket pair
    const clean = s => s.replace(/\*\*/g, '').trim().replace(/^\[(.*)\]$/, '$1').trim();

    for (const line of String(responseText).split('\n')) {
        const match = line.match(FIELD_PATTERN);
        if (match) {
            const field = match[1].toUpperCase().replace(' ', '_');
            const value = clean(match[2]);
            inReasoning = field === 'REASONING';
            if (field === 'RECOMMENDATION') result.recommendation = value;
            else if (field === 'CONFIDENCE') result.confidence = value;
            else if (field === 'RISK_LEVEL') result.riskLevel = value;
            else if (field === 'TIMEFRAME') result.timeframe = value;
            else if (value) reasoningText.push(value);
        } else if (inReasoning && line.trim()) {
            reasoningText.push(clean(line));
        }
    }

    result.reasoning = reasoningText.join(' ').trim();

    // If the model ignored the format entirely, show what it said rather
    // than an empty card.
    if (!result.recommendation && !result.reasoning) {
        result.reasoning = String(responseText).trim();
    }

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
    const rec = analysis.recommendation || 'No recommendation';
    recommendation.textContent = rec;
    recommendation.className = 'text-lg font-bold mb-2';

    const lower = rec.toLowerCase();
    if (lower.includes('sell')) {
        recommendation.classList.add('text-red-500');
    } else if (lower.includes('buy')) {
        recommendation.classList.add('text-green-500');
    } else {
        recommendation.classList.add('text-yellow-500');
    }

    // Set other fields
    reasoning.textContent = analysis.reasoning;
    confidence.textContent = analysis.confidence || '--';
    risk.textContent = analysis.riskLevel || '--';
    timeframe.textContent = analysis.timeframe || '--';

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
