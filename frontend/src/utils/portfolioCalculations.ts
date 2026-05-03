import {
  StockRecommendation,
  PortfolioMetrics,
  PortfolioAllocation,
} from "../types";
import { API_BASE_URL } from "../constants";

export type RiskProfile = "low" | "medium" | "high";

interface AllocationMetrics {
  expectedReturn: number;
  portfolioRisk: number;
  sharpeRatio: number;
  riskProfile: string;
  method: string;
  realRiskFreeRate: number;
  model: string;
}

interface AllocationApiResponse {
  allocations?: Record<string, number>;
  metrics?: AllocationMetrics;
}

interface BackendRecommendation {
  symbol: string;
  pattern: string;
  recommendation: "Strong Buy" | "Buy" | "Accumulate";
  confidence: number;
  entryPrice?: number;
  currentPrice: number;
  targetPrice: number;
  stopLoss: number;
  timeframe: string;
  signalDate?: string;
  signalTime?: string;
  isStale?: boolean;
  rebased?: boolean;
  marketClosed?: boolean;
  predictedReturn?: number;
  atr?: number;
  open: number;
  previousClose: number;
  high: number;
  low: number;
  volume: number;
  change?: number;
  percentageChange?: number;
}

let latestAllocationResponse: AllocationApiResponse | null = null;

export async function calculatePortfolioAllocation(
  recommendations: StockRecommendation[],
  riskProfile: RiskProfile = "medium",
  riskFreeRate: number = 0.03,
  inflationRate: number = 0.02,
): Promise<PortfolioAllocation[]> {
  if (recommendations.length === 0) {
    latestAllocationResponse = null;
    return [];
  }

  try {
    const stocks = recommendations.map((rec) => ({
      symbol: rec.symbol,
      currentPrice: rec.currentPrice,
      entryPrice: rec.currentPrice,
      targetPrice: rec.targetPrice,
      stopLoss: rec.stopLoss,
    }));

    const response = await fetch(`${API_BASE_URL}/api/allocate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        stocks,
        riskProfile,
        riskFreeRate,
        inflationRate,
      }),
    });

    if (!response.ok) {
      latestAllocationResponse = null;
      return fallbackAllocation(recommendations);
    }

    const data: AllocationApiResponse = await response.json();

    latestAllocationResponse = data;

    const allocations: PortfolioAllocation[] = Object.entries(
      data.allocations || {},
    ).map(([symbol, allocation]) => ({
      symbol,
      allocation: allocation as number,
    }));

    return allocations.sort((a, b) => b.allocation - a.allocation);
  } catch (error) {
    console.error("[Portfolio Allocator] Error fetching portfolio allocation:", error);
    latestAllocationResponse = null;
    return fallbackAllocation(recommendations);
  }
}

function fallbackAllocation(
  recommendations: StockRecommendation[],
): PortfolioAllocation[] {
  if (recommendations.length === 0) return [];

  const stockData = recommendations.map((rec) => {
    const expectedReturn =
      ((rec.targetPrice - rec.currentPrice) / rec.currentPrice) * 100;
    const risk = Math.max((1 - rec.confidence) * 10, 0.1);
    return {
      symbol: rec.symbol,
      score: Math.max(expectedReturn / risk, 0.01),
    };
  });

  const totalScore = stockData.reduce((sum, s) => sum + s.score, 0);

  let allocations = stockData.map((stock) => ({
    symbol: stock.symbol,
    allocation: (stock.score / totalScore) * 100,
  }));

  const maxAllocation = 25;
  let needsRebalancing = true;

  while (needsRebalancing) {
    needsRebalancing = false;
    let excessTotal = 0;
    let uncappedStocks = 0;

    allocations.forEach((alloc) => {
      if (alloc.allocation > maxAllocation) {
        excessTotal += alloc.allocation - maxAllocation;
        alloc.allocation = maxAllocation;
        needsRebalancing = true;
      } else {
        uncappedStocks++;
      }
    });

    if (needsRebalancing && uncappedStocks > 0) {
      const redistributeAmount = excessTotal / uncappedStocks;
      allocations = allocations.map((alloc) =>
        alloc.allocation < maxAllocation
          ? { ...alloc, allocation: alloc.allocation + redistributeAmount }
          : alloc,
      );
    }
  }

  return allocations.sort((a, b) => b.allocation - a.allocation);
}

export async function calculatePortfolioMetrics(
  recommendations: StockRecommendation[],
  riskProfile: RiskProfile = "medium",
  riskFreeRate: number = 0.03,
  inflationRate: number = 0.02,
): Promise<PortfolioMetrics> {
  if (recommendations.length === 0) {
    return {
      expectedReturn: 0,
      variance: 0,
      sharpeRatio: 0,
      beta: 0,
    };
  }

  const allocations = await calculatePortfolioAllocation(
    recommendations,
    riskProfile,
    riskFreeRate,
    inflationRate,
  );

  if (allocations.length === 0) {
    return {
      expectedReturn: 0,
      variance: 0,
      sharpeRatio: 0,
      beta: 0,
    };
  }

  if (latestAllocationResponse && latestAllocationResponse.metrics) {
    const aiMetrics = latestAllocationResponse.metrics;

    const expectedReturn = aiMetrics.expectedReturn * 100;
    const portfolioRisk = aiMetrics.portfolioRisk * 100;
    const variance = Math.pow(portfolioRisk, 2);
    const sharpeRatio = aiMetrics.sharpeRatio;
    const marketReturn = 8;
    const beta = expectedReturn / marketReturn;

    return {
      expectedReturn,
      variance,
      sharpeRatio,
      beta,
    };
  }

  let expectedReturn = 0;
  allocations.forEach((alloc) => {
    const stock = recommendations.find((rec) => rec.symbol === alloc.symbol);
    if (stock) {
      const stockReturn =
        ((stock.targetPrice - stock.currentPrice) / stock.currentPrice) * 100;
      expectedReturn += stockReturn * (alloc.allocation / 100);
    }
  });

  const stockVariances = allocations.map((alloc) => {
    const stock = recommendations.find((rec) => rec.symbol === alloc.symbol);
    if (stock) {
      const stockReturn =
        ((stock.targetPrice - stock.currentPrice) / stock.currentPrice) * 100;
      const downside =
        ((stock.currentPrice - stock.stopLoss) / stock.currentPrice) * 100;
      const upside = stockReturn;
      const estimatedStdDev = (upside + downside) / 2;
      return Math.pow(estimatedStdDev, 2);
    }
    return 0;
  });

  const variance = allocations.reduce((sum, alloc, i) => {
    const weight = alloc.allocation / 100;
    return sum + Math.pow(weight, 2) * stockVariances[i];
  }, 0);

  const realRiskFreeRate = riskFreeRate - inflationRate;
  const standardDeviation = Math.sqrt(variance);
  const sharpeRatio =
    standardDeviation > 0
      ? (expectedReturn - realRiskFreeRate * 100) / standardDeviation
      : 0;

  const marketReturn = 8;
  const beta = 1 + (expectedReturn - marketReturn) / marketReturn;

  return {
    expectedReturn: expectedReturn,
    variance: variance,
    sharpeRatio: sharpeRatio,
    beta: beta,
  };
}

interface RealStockData {
  price: number;
  change: number;
  changePercent: number;
  dayHigh: number;
  dayLow: number;
  open: number;
  previousClose: number;
  volume: number;
}

export async function fetchRealStockData(
  symbol: string,
): Promise<RealStockData | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/stock/${symbol}`);
    if (!response.ok) {
      console.warn(`Failed to fetch real data for ${symbol}`);
      return null;
    }
    const data = await response.json();
    return {
      price: data.price ?? 0,
      change: data.change ?? 0,
      changePercent: data.changePercent ?? 0,
      dayHigh: data.dayHigh ?? data.price ?? 0,
      dayLow: data.dayLow ?? data.price ?? 0,
      open: data.open ?? data.price ?? 0,
      previousClose: data.previousClose ?? data.price ?? 0,
      volume: data.volume ?? 0,
    };
  } catch (error) {
    console.warn(`Error fetching data for ${symbol}:`, error);
    return null;
  }
}

export async function updateRecommendationWithLivePrice(
  recommendation: StockRecommendation,
): Promise<StockRecommendation> {
  try {
    const realData = await fetchRealStockData(recommendation.symbol);

    if (realData) {
      return {
        ...recommendation,
        currentPrice: realData.price,
        livePrice: realData.price,
        percentageChange: realData.changePercent,
        change: realData.change,
        high: realData.dayHigh,
        low: realData.dayLow,
        open: realData.open,
        previousClose: realData.previousClose,
        volume: realData.volume,
      };
    }

    return recommendation;
  } catch (error) {
    return recommendation;
  }
}

export async function fetchModelRecommendations(
  hardCap?: number,
): Promise<StockRecommendation[]> {
  try {
    const url = hardCap
      ? `${API_BASE_URL}/api/recommendations/model?limit=${hardCap}`
      : `${API_BASE_URL}/api/recommendations/model`;
    const response = await fetch(url);

    if (!response.ok) {
      return [];
    }

    const data: { recommendations: BackendRecommendation[] } =
      await response.json();

    return data.recommendations.map((rec) => ({
      symbol: rec.symbol,
      pattern: rec.pattern,
      recommendation: rec.recommendation as "Strong Buy" | "Buy" | "Accumulate",
      confidence: rec.confidence,
      entryPrice: rec.entryPrice || rec.currentPrice,
      currentPrice: rec.currentPrice,
      targetPrice: rec.targetPrice,
      stopLoss: rec.stopLoss,
      timeframe: rec.timeframe,
      timestamp: new Date(),
      signalDate: rec.signalDate,
      signalTime: rec.signalTime,
      isStale: rec.isStale ?? false,
      rebased: rec.rebased ?? false,
      marketClosed: rec.marketClosed ?? false,
      predictedReturn: rec.predictedReturn,
      atr: rec.atr,
      open: rec.open,
      previousClose: rec.previousClose,
      high: rec.high,
      low: rec.low,
      volume: rec.volume,
      change: rec.change || 0,
      percentageChange: rec.percentageChange || 0,
    }));
  } catch (error) {
    return [];
  }
}

export function formatPrice(price: number | null | undefined): string {
  if (!price || price === null || price === undefined) {
    return "$0.00";
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(price);
}

export function formatTimestamp(date: Date): string {
  const day = date.getDate().toString().padStart(2, "0");
  const month = (date.getMonth() + 1).toString().padStart(2, "0");
  const year = date.getFullYear().toString().slice(-2);
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  const seconds = date.getSeconds().toString().padStart(2, "0");
  return `${day}/${month}/${year}\n${hours}:${minutes}:${seconds}`;
}

export function getChangeColor(change: number): string {
  if (change > 0) return "text-green-400";
  if (change < 0) return "text-red-400";
  return "text-gray-400";
}

export function formatVolume(volume: number | null | undefined): string {
  if (!volume || volume === null || volume === undefined) {
    return "N/A";
  }
  if (volume >= 1000000000) {
    return (volume / 1000000000).toFixed(2) + "B";
  } else if (volume >= 1000000) {
    return (volume / 1000000).toFixed(2) + "M";
  } else if (volume >= 1000) {
    return (volume / 1000).toFixed(2) + "K";
  }
  return volume.toString();
}
