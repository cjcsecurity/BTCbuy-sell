import { resetStorage } from './helpers/storage.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { AlertManager, sanitizeRules } from '../js/alerts.js';
import { sanitizeSettings, loadSettings } from '../js/settings.js';
import { applySettingsImport, buildSettingsExport, buildScoreHistoryCSV } from '../js/exportImport.js';
import { parseAIResponse, filterModels, buildAnalysisPrompt, validateApiKey } from '../js/ai.js';
import { STORAGE_KEYS, SCORING_CONFIG } from '../js/config.js';

beforeEach(() => resetStorage());

// ---------- alerts ----------

test('alert fires once, re-arms after the value crosses back, then fires again', () => {
    const am = new AlertManager();
    am.addRule({ type: 'price', direction: 'below', threshold: 60000 });
    const state = price => ({ indicators: { btcPrice: price }, score: {} });

    assert.equal(am.evaluate(state(59000)).length, 1);
    assert.equal(am.evaluate(state(58000)).length, 0, 'no repeat while still below');
    am.evaluate(state(61000)); // re-arms
    assert.equal(am.evaluate(state(59500)).length, 1);
    assert.equal(am.history.length, 2);
});

test('sanitizeRules drops malformed rules', () => {
    const rules = sanitizeRules([
        { type: 'price', direction: 'above', threshold: '70000' },
        { type: 'nope', direction: 'above', threshold: 1 },
        { type: 'rsi', direction: 'sideways', threshold: 1 },
        { type: 'fng', direction: 'below', threshold: 'abc' },
        null
    ]);
    assert.equal(rules.length, 1);
    assert.equal(rules[0].threshold, 70000);
});

// ---------- settings ----------

test('sanitizeSettings clamps bad values and drops unknown keys', () => {
    const s = sanitizeSettings({
        scoring: {
            momentum: { rsiRange: 0, macdWeight: -5, bogus: 1 },
            trend: { rsiWeight: 5 }
        },
        risk: { atrPeriod: 7.6, riskPerTrade: 'x' }
    });
    assert.ok(s.scoring.momentum.rsiRange > 0, 'zero range would divide by zero');
    assert.equal(s.scoring.momentum.macdWeight, 0);
    assert.equal(s.scoring.momentum.bogus, undefined);
    assert.equal(s.scoring.trend.rsiWeight, undefined);
    assert.equal(s.risk.atrPeriod, 8);
    assert.equal(s.risk.riskPerTrade, 0.02);
    // keys missing from the input keep their defaults (deep merge)
    assert.equal(s.scoring.sentiment.redditBlendWeight, SCORING_CONFIG.sentiment.redditBlendWeight);
});

// ---------- export / import ----------

test('export includes the real saved settings (v1 exported an empty object)', () => {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify({ scoring: { momentum: { macdWeight: 12 } } }));
    const out = buildSettingsExport();
    assert.equal(out._version, 2);
    assert.equal(out.settings.scoring.momentum.macdWeight, 12);
    assert.equal(JSON.stringify(out).includes(STORAGE_KEYS.API_KEY), false);
});

test('import writes settings where loadSettings reads them', () => {
    const exported = {
        _version: 2,
        settings: { scoring: { trend: { bbCenter: 33 } }, risk: { atrMultiplier: 2.5 } },
        alertRules: [{ type: 'score', direction: 'above', threshold: 70 }, { type: 'x' }],
        aiModel: 'anthropic/claude-sonnet-5.5',
        autoRefreshInterval: 300000
    };
    const applied = applySettingsImport(exported);
    assert.equal(loadSettings().scoring.trend.bbCenter, 33);
    assert.equal(loadSettings().risk.atrMultiplier, 2.5);
    assert.equal(applied.alertRules.length, 1);
    assert.equal(localStorage.getItem(STORAGE_KEYS.AUTO_REFRESH), '300000');
    assert.equal(localStorage.getItem(STORAGE_KEYS.AI_MODEL), 'anthropic/claude-sonnet-5.5');
});

test('import rejects junk and ignores invalid optional fields', () => {
    assert.throws(() => applySettingsImport({}), /_version/);
    assert.throws(() => applySettingsImport({ _version: 2 }), /missing settings/);
    const applied = applySettingsImport({ _version: 1, scoring: {}, aiModel: '<script>', autoRefreshInterval: 5 });
    assert.equal(applied.aiModel, null);
    assert.equal(applied.autoRefreshInterval, null);
});

test('CSV export escapes fields and neutralises formulas', () => {
    const csv = buildScoreHistoryCSV([
        { timestamp: 't', score: 55, aggressiveness: '=HYPERLINK("x")', confidence: 80, price: 90000.123 }
    ]);
    const row = csv.split('\n')[1];
    assert.equal(row, `t,55,"'=HYPERLINK(""x"")",80,90000.12`);
});

// ---------- AI ----------

test('parseAIResponse handles markdown-decorated responses', () => {
    const r = parseAIResponse([
        '**RECOMMENDATION:** Buy',
        '- **Confidence**: 72%',
        '**RISK_LEVEL:** Medium',
        'TIMEFRAME: Long-term (1+ year)',
        '**REASONING:** RSI is oversold.',
        'Fear is elevated.'
    ].join('\n'));
    assert.equal(r.recommendation, 'Buy');
    assert.equal(r.confidence, '72%');
    assert.equal(r.riskLevel, 'Medium');
    assert.equal(r.timeframe, 'Long-term (1+ year)');
    assert.equal(r.reasoning, 'RSI is oversold. Fear is elevated.');
});

test('parseAIResponse falls back to the raw text when the format is ignored', () => {
    const r = parseAIResponse('I think the market looks choppy.');
    assert.equal(r.reasoning, 'I think the market looks choppy.');
});

test('filterModels drops :batch / :free variants and non-chat models', () => {
    const models = filterModels([
        { id: 'anthropic/claude-sonnet-5.5', name: 'Claude Sonnet 5.5' },
        { id: 'anthropic/claude-sonnet-5.5:batch', name: 'batch' },
        { id: 'meta-llama/llama-4-scout:free', name: 'free' },
        { id: 'google/gemini-3-pro-image', name: 'image' },
        { id: 'someco/other-model', name: 'other' }
    ]);
    assert.deepEqual(models.map(m => m.id), ['anthropic/claude-sonnet-5.5']);
    assert.equal(models[0].recommended, true);
});

test('prompt never contains NaN/undefined when data is missing', () => {
    const prompt = buildAnalysisPrompt({
        indicators: { btcPrice: 90000, volume24h: null, rsi: undefined },
        score: { final: 40 },
        aggressiveness: 'Balanced'
    });
    assert.equal(/NaN|undefined/.test(prompt), false);
    assert.match(prompt, /24h Volume: N\/A/);
});

test('validateApiKey', () => {
    assert.equal(validateApiKey('sk-or-v1-abc'), null);
    assert.match(validateApiKey('abc'), /sk-or-/);
    assert.match(validateApiKey(''), /enter/);
});
