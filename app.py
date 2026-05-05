from flask import Flask, render_template, jsonify
import feedparser
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
import re
from datetime import datetime

app = Flask(__name__)
analyzer = SentimentIntensityAnalyzer()

# ─── Categorised RSS Feeds ────────────────────────────────────────────────────
RSS_FEEDS = {
    "US Markets": {
        "Yahoo Finance": "https://finance.yahoo.com/news/rssindex",
        "WSJ Markets":   "https://feeds.a.dj.com/rss/RSSMarketsMain.xml",
        "MarketWatch":   "https://feeds.content.dowjones.io/public/rss/mw_marketpulse",
    },
    "Geopolitics": {
        "Al Jazeera":  "https://www.aljazeera.com/xml/rss/all.xml",
        "NYT World":   "https://rss.nytimes.com/services/xml/rss/nyt/World.xml",
        "Reuters":     "https://feeds.reuters.com/reuters/worldNews",
    },
    "Indian Markets": {
        "Economic Times": "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms",
        "Moneycontrol":   "https://www.moneycontrol.com/rss/marketedge.xml",
        "Business Standard": "https://www.business-standard.com/rss/markets-106.rss",
    },
}

# ─── Category weights for Nifty 50 impact ─────────────────────────────────────
WEIGHTS = {
    "US Markets":     0.55,   # Dow Jones has highest influence
    "Geopolitics":    0.30,   # Wars / global tensions matter
    "Indian Markets": 0.15,   # Domestic news (already priced in)
}


def clean_html(text: str) -> str:
    return re.sub(r'<[^>]+>', '', text).strip()


def sentiment_label(score: float) -> str:
    if score >= 0.05:
        return "Bullish"
    if score <= -0.05:
        return "Bearish"
    return "Neutral"


def impact_tag(score: float) -> str:
    """Returns an impact descriptor for a single news item."""
    abs_s = abs(score)
    if abs_s >= 0.5:
        return "Very High Impact"
    if abs_s >= 0.3:
        return "High Impact"
    if abs_s >= 0.1:
        return "Moderate Impact"
    return "Low Impact"


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/news')
def get_news():
    categorized_news = {cat: [] for cat in RSS_FEEDS}
    cat_totals = {cat: {"total": 0.0, "count": 0} for cat in RSS_FEEDS}

    for category, feeds in RSS_FEEDS.items():
        for source, url in feeds.items():
            try:
                feed = feedparser.parse(url)
                for entry in feed.entries[:6]:
                    title   = entry.get('title', '').strip()
                    summary = clean_html(entry.get('summary', ''))
                    link    = entry.get('link', '')
                    pub     = entry.get('published', '')

                    text    = f"{title}. {summary}"
                    scores  = analyzer.polarity_scores(text)
                    compound = scores['compound']

                    cat_totals[category]["total"] += compound
                    cat_totals[category]["count"] += 1

                    categorized_news[category].append({
                        "source":    source,
                        "title":     title,
                        "summary":   summary[:180] + "…" if len(summary) > 180 else summary,
                        "link":      link,
                        "published": pub,
                        "sentiment": round(compound, 4),
                        "sentiment_label": sentiment_label(compound),
                        "impact_tag": impact_tag(compound),
                    })
            except Exception as exc:
                print(f"[WARN] {source}: {exc}")

    # Sort each category by impact (highest absolute sentiment first)
    for cat in categorized_news:
        categorized_news[cat].sort(key=lambda x: abs(x["sentiment"]), reverse=True)

    # Average sentiment per category
    avg_sentiments = {}
    for cat, data in cat_totals.items():
        avg_sentiments[cat] = round(data["total"] / data["count"], 4) if data["count"] else 0.0

    # Weighted global impact score → Nifty 50 prediction
    global_impact = sum(avg_sentiments[cat] * WEIGHTS[cat] for cat in WEIGHTS)
    global_impact = round(global_impact, 4)

    if global_impact >= 0.15:
        prediction = "Strong Gap Up 🚀"
        prediction_detail = "Highly Positive Global Cues — Nifty likely to open significantly higher"
    elif global_impact >= 0.05:
        prediction = "Gap Up ↑"
        prediction_detail = "Positive Global Cues — Nifty likely to open higher"
    elif global_impact <= -0.15:
        prediction = "Strong Gap Down 📉"
        prediction_detail = "Highly Negative Global Cues — Nifty likely to open significantly lower"
    elif global_impact <= -0.05:
        prediction = "Gap Down ↓"
        prediction_detail = "Negative Global Cues — Nifty likely to open lower"
    else:
        prediction = "Flat Opening ↔"
        prediction_detail = "Mixed / Neutral Global Cues — Nifty likely to open near previous close"

    # Top 5 most impactful stories across all categories
    all_stories = []
    for cat, items in categorized_news.items():
        for item in items:
            all_stories.append({**item, "category": cat})
    all_stories.sort(key=lambda x: abs(x["sentiment"]), reverse=True)
    top_impact = all_stories[:5]

    return jsonify({
        "news":              categorized_news,
        "sentiment_scores":  avg_sentiments,
        "global_impact":     global_impact,
        "prediction":        prediction,
        "prediction_detail": prediction_detail,
        "top_impact_stories": top_impact,
        "weights":           WEIGHTS,
        "timestamp":         datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"),
    })


if __name__ == '__main__':
    app.run(debug=True, port=5000)
