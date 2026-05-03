import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
const isProduction =
  process.env.SUPABASE_ENV === "production" ||
  process.env.NODE_ENV === "production";

if (isProduction && (!supabaseUrl || !supabaseKey)) {
  console.warn("Supabase credentials not configured. Database features disabled.");
}

if (!isProduction) {
  console.warn("Running in development mode.");
}

export const supabase =
  isProduction && supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey)
    : null;

export async function saveRecommendation(recommendation) {
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from("recommendations")
      .insert({
        symbol: recommendation.symbol,
        current_price: recommendation.currentPrice,
        entry_price: recommendation.entryPrice || recommendation.currentPrice,
        target_price: recommendation.targetPrice,
        stop_loss: recommendation.stopLoss,
        confidence: recommendation.confidence ?? recommendation.score ?? null,
        action: recommendation.action || recommendation.recommendation,
        timeframe: recommendation.timeframe || "Intraday",
        timestamp: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error("Error saving recommendation:", error.message);
    return null;
  }
}

const SAVE_CACHE_EXPIRY = 24 * 60 * 60 * 1000;

export async function saveRecommendations(recommendations) {
  if (!supabase || !recommendations || recommendations.length === 0)
    return null;

  try {
    const now = Date.now();
    const yesterday = new Date(now - SAVE_CACHE_EXPIRY).toISOString();

    const { data: recentRecs } = await supabase
      .from("recommendations")
      .select("symbol, confidence")
      .gte("timestamp", yesterday);

    const recentMap = new Map();
    (recentRecs || []).forEach((rec) => {
      const confidenceRange = `${rec.symbol}-${Math.floor(rec.confidence * 10)}`;
      recentMap.set(confidenceRange, true);
    });

    const recordsToSave = recommendations.filter((rec) => {
      const confidenceRange = `${rec.symbol}-${Math.floor(rec.confidence * 10)}`;
      return !recentMap.has(confidenceRange);
    });

    if (recordsToSave.length === 0) {
      return null;
    }

    const records = recordsToSave.map((rec) => ({
      symbol: rec.symbol,
      current_price: rec.currentPrice,
      entry_price: rec.entryPrice || rec.currentPrice,
      target_price: rec.targetPrice,
      stop_loss: rec.stopLoss,
      confidence: rec.confidence ?? rec.score ?? null,
      action: rec.action || rec.recommendation,
      timeframe: rec.timeframe || "Intraday",
      timestamp: new Date().toISOString(),
    }));

    const { data, error } = await supabase
      .from("recommendations")
      .insert(records)
      .select();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error("Error saving recommendations:", error.message);
    return null;
  }
}

export async function getRecommendationHistory(limit = 100) {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from("recommendations")
      .select("*")
      .order("timestamp", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("Error fetching recommendation history:", error.message);
    return [];
  }
}

let lastPortfolioSnapshot = null;
const PORTFOLIO_SNAPSHOT_CACHE_EXPIRY = 1 * 60 * 60 * 1000;

function generateSnapshotHash(allocations, metrics) {
  const allocStr = JSON.stringify(
    Object.entries(allocations.mid_risk || {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([sym, alloc]) => `${sym}:${Math.round(alloc * 10) / 10}`)
  );
  const metricsStr = JSON.stringify({
    expectedReturn: Math.round(metrics.expectedReturn * 100) / 100,
    portfolioRisk: Math.round(metrics.portfolioRisk * 100) / 100,
    sharpeRatio: Math.round(metrics.sharpeRatio * 100) / 100,
  });
  return `${allocStr}|${metricsStr}`;
}

export async function savePortfolioSnapshot(allocations, metrics, riskReward = 0) {
  if (!supabase) return null;

  try {
    const now = Date.now();
    const snapshotHash = generateSnapshotHash(allocations, metrics);

    if (
      lastPortfolioSnapshot &&
      lastPortfolioSnapshot.hash === snapshotHash &&
      now - lastPortfolioSnapshot.timestamp < PORTFOLIO_SNAPSHOT_CACHE_EXPIRY
    ) {
      return null;
    }

    lastPortfolioSnapshot = {
      hash: snapshotHash,
      timestamp: now,
    };

    const { data, error } = await supabase
      .from("portfolio_snapshots")
      .insert({
        allocations_low_risk: allocations.low_risk,
        allocations_mid_risk: allocations.mid_risk,
        allocations_high_risk: allocations.high_risk,
        expected_return: metrics.expectedReturn,
        portfolio_risk: metrics.portfolioRisk,
        sharpe_ratio: metrics.sharpeRatio,
        risk_reward: riskReward,
        timestamp: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error("Error saving portfolio snapshot:", error.message);
    return null;
  }
}

const lastPriceCache = new Map();

export async function savePriceHistory(symbol, priceData) {
  if (!supabase || !priceData.price) return null;

  try {
    const currentPrice = priceData.price;
    const lastPrice = lastPriceCache.get(symbol);

    if (lastPrice !== undefined && Math.abs(lastPrice - currentPrice) < 0.01) {
      return null;
    }

    lastPriceCache.set(symbol, currentPrice);

    const { data, error } = await supabase
      .from("price_history")
      .insert({
        symbol: symbol,
        price: currentPrice,
        change_percent:
          priceData.changePercent ?? priceData.change_percent ?? null,
        volume: priceData.volume ?? null,
        day_high: priceData.dayHigh ?? priceData.day_high ?? null,
        day_low: priceData.dayLow ?? priceData.day_low ?? null,
        timestamp: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      if (error.code === "23505") return null;
      throw error;
    }
    return data;
  } catch (error) {
    console.error("Error saving price history:", error.message);
    return null;
  }
}
