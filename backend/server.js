import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { exec } from "child_process";
import { promisify } from "util";
import path from "path";
import { fileURLToPath } from "url";
import CacheManager from "./utils/cache.js";
import {
  supabase,
  saveRecommendations,
  savePortfolioSnapshot,
  getRecommendationHistory,
  savePriceHistory,
} from "./utils/supabase.js";

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;
const INFERENCE_URL = process.env.INFERENCE_URL || "http://127.0.0.1:8000";

app.use(
  cors({
    origin: true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  }),
);

app.options("*", cors());

app.use(express.json());

app.use((req, res, next) => {
  if (req.path.includes("/model")) {
    req.setTimeout(120000);
    res.setTimeout(120000);
  }
  next();
});

const cache = new CacheManager(55 * 60 * 1000);

const CACHE_TTL = {
  stock: 30 * 60 * 1000,
  chart: 24 * 60 * 60 * 1000,
  news: 4 * 60 * 60 * 1000,
  allocate: 60 * 60 * 1000,
  recommendations: 55 * 60 * 1000,
};

const SERVICES = {
  stock: path.join(__dirname, "services", "stock", "yahoo_stock.py"),
  chart: path.join(__dirname, "services", "chart", "yahoo_chart.py"),
  news: path.join(__dirname, "services", "news", "yahoo_news.py"),
  allocation: path.join(
    __dirname,
    "services",
    "allocation",
    "portfolio_optimizer.py",
  ),
};

const isProduction = process.env.NODE_ENV === "production";

async function executePythonService(scriptPath, args = []) {
  const pythonCmd = "python3";
  const command = `${pythonCmd} "${scriptPath}" ${args
    .map((arg) => `'${arg}'`)
    .join(" ")}`;

  if (!isProduction) {
    console.log(`Executing: ${command.substring(0, 100)}...`);
  }

  try {
    const { stdout, stderr } = await execAsync(command, {
      timeout: 90000,
      maxBuffer: 10 * 1024 * 1024,
    });

    if (stderr && !stderr.includes("FutureWarning")) {
      console.warn(`Python warning: ${stderr}`);
    }

    return JSON.parse(stdout);
  } catch (error) {
    console.error(
      `Python service error (${path.basename(scriptPath)}):`,
      error.message,
    );
    if (error.stderr && !isProduction) {
      console.error(`  Stderr: ${error.stderr}`);
    }
    throw error;
  }
}

async function handleCachedRequest(
  cacheKey,
  fetchFn,
  fallbackData = null,
  customTtl = null,
) {
  const cached = cache.get(cacheKey);
  if (cached) {
    return { data: cached, fromCache: true };
  }

  try {
    const data = await fetchFn();
    cache.set(cacheKey, data, customTtl);
    return { data, fromCache: false };
  } catch (error) {
    const stale = cache.getStale(cacheKey);
    if (stale) {
      console.warn(`Serving stale cache for ${cacheKey}`);
      return { data: stale, fromCache: true, isStale: true };
    }
    if (fallbackData) {
      return { data: fallbackData, fromCache: false, isFallback: true };
    }
    throw error;
  }
}

app.get("/", (req, res) => {
  res.json({
    message: "Financial Advisor API",
    version: "1.0.0",
    endpoints: {
      health: "/api/health",
      stock: "/api/stock/:symbol",
      chart: "/api/chart/:symbol",
      news: "/api/news/:symbol",
      allocate: "/api/allocate",
      recommendations: "/api/recommendations",
    },
  });
});

app.get("/api/stock/:symbol", async (req, res) => {
  const { symbol } = req.params;
  const cacheKey = cache.generateKey("stock", symbol);

  try {
    const { data } = await handleCachedRequest(
      cacheKey,
      () => executePythonService(SERVICES.stock, [symbol]),
      null,
      CACHE_TTL.stock,
    );

    if (data.error) {
      return res.status(404).json({ error: data.error });
    }

    if (supabase && data.price) {
      savePriceHistory(symbol, data).catch((err) =>
        console.error(`Failed to save price history for ${symbol}:`, err),
      );
    }

    res.json(data);
  } catch (error) {
    console.error(`Stock endpoint error (${symbol}):`, error.message);
    res.status(500).json({ error: "Failed to fetch stock data" });
  }
});

app.get("/api/chart/:symbol", async (req, res) => {
  const { symbol } = req.params;
  const { period1, period2, interval = "1d" } = req.query;
  const cacheKey = cache.generateKey(
    "chart",
    symbol,
    period1,
    period2,
    interval,
  );

  try {
    const { data } = await handleCachedRequest(
      cacheKey,
      () =>
        executePythonService(SERVICES.chart, [
          symbol,
          period1,
          period2,
          interval,
        ]),
      null,
      CACHE_TTL.chart,
    );

    if (data.chart && data.chart.error) {
      return res.status(404).json({ error: data.chart.error.description });
    }

    res.json(data);
  } catch (error) {
    console.error(`Chart endpoint error (${symbol}):`, error.message);
    res.status(500).json({ error: "Failed to fetch chart data" });
  }
});

app.get("/api/stock-news/:symbol", async (req, res) => {
  const { symbol } = req.params;
  const cacheKey = cache.generateKey("news", symbol);

  try {
    const { data } = await handleCachedRequest(
      cacheKey,
      async () => {
        const result = await executePythonService(SERVICES.news, [
          symbol,
          "10",
        ]);
        return result.news || [];
      },
      [],
      CACHE_TTL.news,
    );

    res.json({ news: data });
  } catch (error) {
    console.error(`News endpoint error (${symbol}):`, error.message);
    res.status(500).json({ error: "Failed to fetch news", news: [] });
  }
});

app.post("/api/allocate", async (req, res) => {
  const {
    stocks,
    riskProfile = "medium",
    riskFreeRate = 0.03,
    inflationRate = 0.02,
  } = req.body;

  if (!stocks || !Array.isArray(stocks) || stocks.length === 0) {
    return res.status(400).json({ error: "Invalid or empty stocks array" });
  }

  const validRiskProfiles = ["low", "medium", "high"];
  if (!validRiskProfiles.includes(riskProfile)) {
    return res.status(400).json({
      error: `Invalid riskProfile. Must be one of: ${validRiskProfiles.join(", ")}`,
    });
  }

  const cacheKey = cache.generateKey(
    "allocation",
    JSON.stringify(stocks),
    riskProfile,
    riskFreeRate,
    inflationRate,
  );

  try {
    const { data } = await handleCachedRequest(
      cacheKey,
      async () => {
        const stocksJson = JSON.stringify(stocks);
        return await executePythonService(SERVICES.allocation, [
          stocksJson,
          riskProfile,
          riskFreeRate.toString(),
          inflationRate.toString(),
        ]);
      },
      null,
      CACHE_TTL.allocate,
    );

    if (data.error) {
      return res.status(400).json({ error: data.error });
    }

    if (supabase && data.allocations && data.metrics) {
      try {
        const allocsPromises = validRiskProfiles.map((profile) => {
          const profileCacheKey = cache.generateKey(
            "allocation",
            JSON.stringify(stocks),
            profile,
            riskFreeRate,
            inflationRate,
          );
          return handleCachedRequest(
            profileCacheKey,
            async () => {
              const stocksJson = JSON.stringify(stocks);
              return await executePythonService(SERVICES.allocation, [
                stocksJson,
                profile,
                riskFreeRate.toString(),
                inflationRate.toString(),
              ]);
            },
            null,
            CACHE_TTL.allocate,
          );
        });

        const [lowRiskData, midRiskData, highRiskData] =
          await Promise.all(allocsPromises);

        const avgRiskReward =
          data.stocks && data.stocks.length > 0
            ? (
                data.stocks.reduce(
                  (sum, s) => sum + (s.riskRewardRatio || 0),
                  0,
                ) / data.stocks.length
              ).toFixed(4)
            : 0;

        await savePortfolioSnapshot(
          {
            low_risk: lowRiskData.data?.allocations || {},
            mid_risk: midRiskData.data?.allocations || {},
            high_risk: highRiskData.data?.allocations || {},
          },
          data.metrics,
          parseFloat(avgRiskReward),
        );
      } catch (saveErr) {
        console.error("Failed to save portfolio snapshot:", saveErr.message);
      }
    }

    res.json(data);
  } catch (error) {
    console.error(`Allocation endpoint error:`, error.message);
    res.status(500).json({
      error: "Failed to calculate portfolio allocation",
      details: error.message,
    });
  }
});

app.get("/api/recommendations/model", async (req, res) => {
  const hardCap = req.query.limit ? parseInt(req.query.limit) : 0;
  const cacheKey = cache.generateKey("model-recommendations", hardCap);

  try {
    const { data } = await handleCachedRequest(
      cacheKey,
      async () => {
        const inferRes = await fetch(`${INFERENCE_URL}/infer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ num_recommendations: hardCap }),
          signal: AbortSignal.timeout(90000),
        });
        if (!inferRes.ok) {
          throw new Error(`Inference server returned ${inferRes.status}`);
        }
        const inferData = await inferRes.json();

        return (inferData.signals || []).map((s) => ({
          symbol: s.symbol,
          pattern: s.market_closed
            ? "AI Next-Session Forecast"
            : "AI Intraday Forecast",
          recommendation: s.recommendation,
          confidence: s.score,
          entryPrice: s.entry_price,
          currentPrice: s.current_price,
          targetPrice: s.target_price,
          stopLoss: s.stop_loss,
          timeframe: s.market_closed ? "Tomorrow" : "Intraday",
          signalDate: s.signal_date,
          signalTime: s.signal_time,
          isStale: false,
          rebased: false,
          marketClosed: s.market_closed,
          open: s.current_price,
          previousClose: s.current_price,
          high: s.current_price,
          low: s.current_price,
          volume: 0,
          predictedReturn: s.predicted_return,
          atr: s.atr,
        }));
      },
      [],
      CACHE_TTL.recommendations,
    );

    if (data.error) {
      return res.json({
        recommendations: [],
        warning: "Model service error: " + data.error,
      });
    }

    if (supabase && data && data.length > 0) {
      saveRecommendations(data).catch((err) =>
        console.error("Failed to save recommendations to database:", err),
      );
    }

    res.json({ recommendations: data });
  } catch (error) {
    console.error(`Recommendations endpoint error:`, error.message);

    res.json({
      recommendations: [],
      warning: "Model service temporarily unavailable. Please try again later.",
    });
  }
});

app.get("/api/events", async (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  try {
    const upstream = await fetch(`${INFERENCE_URL}/events`, {
      headers: { Accept: "text/event-stream" },
    });

    if (!upstream.ok || !upstream.body) {
      res.write(
        `data: {"type":"ERROR","message":"Inference server unreachable"}\n\n`,
      );
      res.end();
      return;
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();

    const pump = async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(decoder.decode(value, { stream: true }));
        }
      } catch {}
      res.end();
    };

    req.on("close", () => {
      reader.cancel();
    });

    pump();
  } catch (error) {
    console.error("SSE proxy error:", error.message);
    res.write(`data: {"type":"ERROR","message":"${error.message}"}\n\n`);
    res.end();
  }
});

app.get("/api/positions", async (req, res) => {
  try {
    const upstream = await fetch(`${INFERENCE_URL}/positions`);
    const data = await upstream.json();
    res.json(data);
  } catch (error) {
    console.error("Positions endpoint error:", error.message);
    res.json({ positions: [] });
  }
});

app.get("/api/positions/all", async (req, res) => {
  const { limit = 100 } = req.query;
  try {
    const upstream = await fetch(
      `${INFERENCE_URL}/positions/all?limit=${limit}`,
    );
    const data = await upstream.json();
    res.json(data);
  } catch (error) {
    console.error("Positions/all endpoint error:", error.message);
    res.json({ positions: [] });
  }
});

app.get("/api/recommendations/history", async (req, res) => {
  const { limit = 100 } = req.query;

  try {
    const history = await getRecommendationHistory(parseInt(limit));
    res.json({ history });
  } catch (error) {
    console.error("Error fetching recommendation history:", error);
    res.status(500).json({
      error: "Failed to fetch recommendation history",
      history: [],
    });
  }
});

const healthHandler = async (req, res) => {
  try {
    const cacheStats = cache.stats();

    let inferenceHealth = { status: "unknown" };
    try {
      const hRes = await fetch(`${INFERENCE_URL}/health`, {
        signal: AbortSignal.timeout(3000),
      });
      inferenceHealth = await hRes.json();
    } catch {
      inferenceHealth = { status: "unreachable" };
    }

    res.json({
      status: "OK",
      timestamp: new Date().toISOString(),
      environment: isProduction ? "production" : "development",
      cache: {
        size: cacheStats.size,
        ttl: `${cacheStats.ttl / 60000} minutes`,
      },
      inference_server: inferenceHealth,
      services: {
        stock: "Python (yfinance)",
        chart: "Python (yfinance)",
        news: "Python (yfinance)",
        allocation: "Python (Risk-Profile-Based)",
        model: `FastAPI (${INFERENCE_URL})`,
      },
    });
  } catch (error) {
    console.error("Health check error:", error);
    res
      .status(200)
      .json({ status: "OK", message: "Basic health check passed" });
  }
};

app.get("/health", healthHandler);
app.get("/api/health", healthHandler);

app.get("/api/cache/stats", (req, res) => {
  const stats = cache.stats();
  res.json({
    status: "ok",
    cacheSize: stats.size,
    ttlMinutes: Math.round(cache.ttl / 60000),
    ttlByEndpoint: {
      stock: Math.round(CACHE_TTL.stock / 60000) + " minutes",
      chart: Math.round(CACHE_TTL.chart / 60 / 60 / 1000) + " hours",
      news: Math.round(CACHE_TTL.news / 60000) + " minutes",
      allocate: Math.round(CACHE_TTL.allocate / 60000) + " minutes",
      recommendations:
        Math.round(CACHE_TTL.recommendations / 60000) + " minutes",
    },
    entries: stats.entries.slice(0, 20),
  });
});

app.post("/api/cache/clear", (req, res) => {
  const { endpointType } = req.body;

  if (endpointType) {
    const stats = cache.stats();
    let cleared = 0;

    stats.entries.forEach((key) => {
      if (key.includes(endpointType)) {
        cache.delete(key);
        cleared++;
      }
    });

    return res.json({
      status: "ok",
      message: `Cleared ${cleared} cache entries for ${endpointType}`,
    });
  }

  const beforeSize = cache.stats().size;
  cache.clear();

  res.json({
    status: "ok",
    message: `Cleared all cache (${beforeSize} entries removed)`,
  });
});

app.post("/api/cache/cleanup", (req, res) => {
  const removed = cache.cleanup();
  res.json({
    status: "ok",
    message: `Removed ${removed} expired cache entries`,
    remainingSize: cache.stats().size,
  });
});

const server = app.listen(PORT, async () => {
  console.log(`Backend server running on port ${PORT}`);
  console.log("Data fetching: Python microservices (yfinance)");
  console.log(`Cache duration: ${cache.ttl / 60000} minutes`);
  console.log("Model will be loaded on first request (pre-warming disabled)");
});

server.timeout = 120000;
server.keepAliveTimeout = 125000;
server.headersTimeout = 126000;
