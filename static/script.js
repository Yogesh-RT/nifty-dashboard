/* ─────────────────────────────────────────────────────────────────────────────
   NIFTY 50 GLOBAL IMPACT DASHBOARD  ·  script.js
   ───────────────────────────────────────────────────────────────────────────── */

'use strict';

// Chart instances (kept so we can destroy/re-create on refresh)
let sentimentChart = null;
let gaugeChart     = null;
let weightChart    = null;

// ── COLOURS ───────────────────────────────────────────────────────────────────
const C = {
    us:      '#3b82f6',
    geo:     '#a855f7',
    india:   '#f97316',
    bull:    '#00d68f',
    bear:    '#ff4d6d',
    neutral: '#ffd166',
    border:  'rgba(255,255,255,0.07)',
    surface2:'#1a2236',
};

// ── ENTRY POINT ───────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', loadData);

async function loadData() {
    // Reset spinning loaders
    setKpiLoader('kpi-prediction');
    setKpiLoader('kpi-us');
    setKpiLoader('kpi-geo');
    setKpiLoader('kpi-india');
    document.getElementById('impact-list').innerHTML =
        `<div class="loading-bar"><div class="loading-fill"></div></div>`;

    try {
        const res  = await fetch('/api/news');
        const data = await res.json();
        render(data);
    } catch (err) {
        console.error('Failed to load data:', err);
        document.getElementById('kpi-prediction').innerHTML =
            `<div class="kpi-label">ERROR</div>
             <div class="kpi-value kpi-bear">Could not load data</div>
             <div class="kpi-detail">Check your Flask server is running on port 5000.</div>`;
    }
}

// ── MAIN RENDER ───────────────────────────────────────────────────────────────
function render(data) {
    const { news, sentiment_scores, global_impact, prediction,
            prediction_detail, top_impact_stories, weights, timestamp } = data;

    document.getElementById('timestamp').textContent = timestamp;

    renderKpis(prediction, prediction_detail, global_impact, sentiment_scores);
    renderCharts(sentiment_scores, global_impact, weights);
    renderTopImpact(top_impact_stories);
    renderNewsColumn('news-us',    'us',    news['US Markets'],    sentiment_scores['US Markets']);
    renderNewsColumn('news-geo',   'geo',   news['Geopolitics'],   sentiment_scores['Geopolitics']);
    renderNewsColumn('news-india', 'india', news['Indian Markets'],sentiment_scores['Indian Markets']);
    updateColScore('score-us',    sentiment_scores['US Markets']);
    updateColScore('score-geo',   sentiment_scores['Geopolitics']);
    updateColScore('score-india', sentiment_scores['Indian Markets']);
}

// ── KPI CARDS ─────────────────────────────────────────────────────────────────
function setKpiLoader(id) {
    document.getElementById(id).innerHTML =
        `<div class="kpi-loader"><div class="spinner"></div><span>Analysing…</span></div>`;
}

function renderKpis(prediction, detail, globalScore, scores) {
    // Main prediction card
    const cls = scoreClass(globalScore);
    document.getElementById('kpi-prediction').innerHTML = `
        <div class="kpi-label">🎯 Nifty 50 Opening Prediction</div>
        <div class="kpi-value ${cls}">${prediction}</div>
        <div class="kpi-detail">${detail}</div>
    `;

    renderScoreKpi('kpi-us',    '🇺🇸 Dow Jones / US Markets', scores['US Markets']);
    renderScoreKpi('kpi-geo',   '🌍 Geopolitical Sentiment',  scores['Geopolitics']);
    renderScoreKpi('kpi-india', '🇮🇳 Indian Markets',          scores['Indian Markets']);
}

function renderScoreKpi(id, label, score) {
    const cls       = scoreClass(score);
    const label_s   = score >= 0.05 ? 'Bullish' : (score <= -0.05 ? 'Bearish' : 'Neutral');
    const pct       = (score * 100).toFixed(1);
    document.getElementById(id).innerHTML = `
        <div class="kpi-label">${label}</div>
        <div class="kpi-score-num ${cls}">${pct > 0 ? '+' : ''}${pct}</div>
        <div class="kpi-detail">${label_s} sentiment</div>
    `;
}

function updateColScore(id, score) {
    const el = document.getElementById(id);
    const cls = scoreClass(score);
    el.className = `col-score ${cls}`;
    const pct = (score * 100).toFixed(1);
    el.textContent = `${pct > 0 ? '+' : ''}${pct}`;
}

// ── CHARTS ────────────────────────────────────────────────────────────────────
function renderCharts(scores, globalImpact, weights) {
    renderSentimentChart(scores);
    renderGaugeChart(globalImpact);
    renderWeightChart(weights);
}

function renderSentimentChart(scores) {
    const ctx = document.getElementById('sentimentChart').getContext('2d');
    if (sentimentChart) sentimentChart.destroy();

    const categories = ['US Markets', 'Geopolitics', 'Indian Markets'];
    const values     = categories.map(c => +(scores[c] * 100).toFixed(2));
    const colors     = [C.us, C.geo, C.india];
    const bgs        = colors.map(c => c + '30');

    sentimentChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['🇺🇸 US Markets', '🌍 Geopolitics', '🇮🇳 Indian Markets'],
            datasets: [{
                label: 'Sentiment Score',
                data: values,
                backgroundColor: bgs,
                borderColor: colors,
                borderWidth: 2,
                borderRadius: 8,
                borderSkipped: false,
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 900, easing: 'easeOutQuart' },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => `  Sentiment: ${ctx.parsed.y > 0 ? '+' : ''}${ctx.parsed.y.toFixed(2)}`,
                    },
                    backgroundColor: '#1a2236',
                    borderColor: C.border,
                    borderWidth: 1,
                    titleColor: '#f0f4ff',
                    bodyColor: '#8898b4',
                    padding: 12,
                },
            },
            scales: {
                x: {
                    grid: { color: C.border },
                    ticks: { color: '#8898b4', font: { size: 12, weight: '600' } },
                },
                y: {
                    grid: { color: C.border },
                    ticks: {
                        color: '#8898b4',
                        callback: v => (v > 0 ? '+' : '') + v.toFixed(1),
                    },
                },
            },
        },
    });
}

function renderGaugeChart(score) {
    const ctx = document.getElementById('gaugeChart').getContext('2d');
    if (gaugeChart) gaugeChart.destroy();

    // Clamp score to [-1, 1] and map to [0, 100] for the gauge
    const clamped = Math.max(-1, Math.min(1, score));
    const value   = (clamped + 1) * 50;  // 0 = full bear, 50 = neutral, 100 = full bull
    const color   = score >= 0.05 ? C.bull : (score <= -0.05 ? C.bear : C.neutral);

    gaugeChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            datasets: [{
                data: [value, 100 - value],
                backgroundColor: [color + 'cc', C.surface2],
                borderColor: [color, 'transparent'],
                borderWidth: [2, 0],
                circumference: 180,
                rotation: 270,
                borderRadius: 4,
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '72%',
            animation: { animateRotate: true, duration: 1000, easing: 'easeOutQuart' },
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
        },
    });

    const pct = (score * 100).toFixed(1);
    const cls = score >= 0.05 ? 'kpi-bull' : (score <= -0.05 ? 'kpi-bear' : 'kpi-neu');
    document.getElementById('gauge-label').innerHTML =
        `<span class="${cls}">${pct > 0 ? '+' : ''}${pct}</span>`;
}

function renderWeightChart(weights) {
    const ctx = document.getElementById('weightChart').getContext('2d');
    if (weightChart) weightChart.destroy();

    weightChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['🇺🇸 US Markets', '🌍 Geopolitics', '🇮🇳 Indian Markets'],
            datasets: [{
                data: [weights['US Markets']*100, weights['Geopolitics']*100, weights['Indian Markets']*100],
                backgroundColor: [C.us + '99', C.geo + '99', C.india + '99'],
                borderColor: [C.us, C.geo, C.india],
                borderWidth: 2,
                borderRadius: 4,
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '60%',
            animation: { duration: 800, easing: 'easeOutQuart' },
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: '#8898b4',
                        font: { size: 11 },
                        padding: 12,
                        boxWidth: 10,
                        boxHeight: 10,
                    },
                },
                tooltip: {
                    callbacks: {
                        label: ctx => `  ${ctx.label}: ${ctx.parsed.toFixed(0)}%`,
                    },
                    backgroundColor: '#1a2236',
                    borderColor: C.border,
                    borderWidth: 1,
                    titleColor: '#f0f4ff',
                    bodyColor: '#8898b4',
                    padding: 12,
                },
            },
        },
    });
}

// ── TOP IMPACT STORIES ────────────────────────────────────────────────────────
function renderTopImpact(stories) {
    const list = document.getElementById('impact-list');
    list.innerHTML = '';

    if (!stories || stories.length === 0) {
        list.innerHTML = `<p style="color:var(--text-3);font-size:0.85rem">No stories yet.</p>`;
        return;
    }

    stories.forEach((item, i) => {
        const sentClass = item.sentiment_label.toLowerCase().replace('bullish','bull').replace('bearish','bear').replace('neutral','neu');
        const tagClass  = impactTagClass(item.impact_tag);
        const barHeight = Math.min(100, Math.round(Math.abs(item.sentiment) * 100)) + '%';

        const el = document.createElement('a');
        el.href   = item.link || '#';
        el.target = '_blank';
        el.rel    = 'noopener noreferrer';
        el.className = 'impact-item';
        el.style.animationDelay = `${i * 0.08}s`;

        el.innerHTML = `
            <div class="impact-rank">${i + 1}</div>
            <div class="impact-bar-wrap">
                <div class="impact-bar ${sentClass}" style="height:${barHeight}"></div>
            </div>
            <div class="impact-content">
                <div class="impact-title">${escHtml(item.title)}</div>
                <div class="impact-meta">
                    <span>${escHtml(item.source)}</span>
                    <span>·</span>
                    <span>${item.category || ''}</span>
                    <span>·</span>
                    <span>${formatDate(item.published)}</span>
                </div>
            </div>
            <div class="impact-tag ${tagClass}">${item.impact_tag}</div>
            <div class="impact-sentiment ${sentClass}">${item.sentiment_label}</div>
        `;

        list.appendChild(el);
    });
}

function impactTagClass(tag) {
    if (tag === 'Very High Impact') return 'very-high';
    if (tag === 'High Impact')      return 'high';
    if (tag === 'Moderate Impact')  return 'moderate';
    return 'low';
}

// ── NEWS COLUMNS ──────────────────────────────────────────────────────────────
function renderNewsColumn(containerId, colorKey, items, avgScore) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';

    if (!items || items.length === 0) {
        container.innerHTML =
            `<p style="padding:1rem;color:var(--text-3);font-size:0.82rem">No news available.</p>`;
        return;
    }

    items.forEach((item, i) => {
        const card  = document.createElement('div');
        card.className = `news-card ${colorKey}`;
        card.style.animationDelay = `${i * 0.07}s`;

        const barWidth = Math.min(100, Math.round(Math.abs(item.sentiment) * 100)) + '%';

        card.innerHTML = `
            <div class="news-card-source ${colorKey}">
                <span class="source-dot"></span>
                ${escHtml(item.source)}
            </div>
            <a class="news-card-title" href="${item.link}" target="_blank" rel="noopener noreferrer">
                ${escHtml(item.title)}
            </a>
            ${item.summary ? `<div class="news-card-summary">${escHtml(item.summary)}</div>` : ''}
            <div class="news-card-footer ${item.sentiment_label}">
                <span class="sentiment-pill ${item.sentiment_label}">${item.sentiment_label}</span>
                <div class="impact-score-bar">
                    <div class="impact-score-fill" style="width:${barWidth}"></div>
                </div>
                <span class="news-card-date">${formatDate(item.published)}</span>
            </div>
        `;

        container.appendChild(card);
    });
}

// ── HELPERS ───────────────────────────────────────────────────────────────────
function scoreClass(score) {
    if (score >= 0.05)  return 'kpi-bull';
    if (score <= -0.05) return 'kpi-bear';
    return 'kpi-neu';
}

function formatDate(str) {
    if (!str) return '';
    try {
        const d = new Date(str);
        if (isNaN(d.getTime())) return str.slice(0, 16);
        return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) +
               ' · ' + d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    } catch {
        return str.slice(0, 16);
    }
}

function escHtml(str) {
    if (!str) return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
