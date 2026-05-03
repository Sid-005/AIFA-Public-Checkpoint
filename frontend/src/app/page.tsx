"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { StockRecommendation, SortColumn, SortDirection } from "../types";
import { Notification, NotificationType } from "../types/notification";
import {
  fetchModelRecommendations,
  updateRecommendationWithLivePrice,
} from "../utils/portfolioCalculations";
import { useSSE, SSEEvent } from "../hooks/useSSE";
import Header from "../components/Header";
import StockRecommendationsTable from "../components/StockRecommendationsTable";
import StockDetailsPanel from "../components/StockDetailsPanel";
import PortfolioMetricsSidebar from "../components/PortfolioMetricsSidebar";
import RecommendationHistoryModal from "../components/RecommendationHistoryModal";
import ToastNotification from "../components/ToastNotification";

export default function Home() {
  const [stockRecommendations, setStockRecommendations] = useState<
    StockRecommendation[]
  >([]);
  const [recommendationHistory, setRecommendationHistory] = useState<
    StockRecommendation[]
  >([]);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [selectedStock, setSelectedStock] =
    useState<StockRecommendation | null>(null);
  const [sortColumn, setSortColumn] = useState<SortColumn>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [isChartExpanded, setIsChartExpanded] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [activeToasts, setActiveToasts] = useState<Notification[]>([]);
  const [searchTicker, setSearchTicker] = useState("");
  const [newlyAddedSymbol, setNewlyAddedSymbol] = useState<string | null>(null);
  const notificationIdCounter = useRef<number>(0);
  const recommendationsRef = useRef<StockRecommendation[]>([]);

  const completedRecommendations = useRef<Set<string>>(new Set());

  const lastNotifiedAt = useRef<Map<string, number>>(new Map());

  const isInitialized = useRef<boolean>(false);

  const previousPrices = useRef<Map<string, number>>(new Map());

  const addNotification = useCallback(
    (type: NotificationType, symbol: string, message: string) => {
      const now = Date.now();
      const last = lastNotifiedAt.current.get(symbol) || 0;
      const COOLDOWN_MS = 5000;
      if (now - last < COOLDOWN_MS) {
        return;
      }

      lastNotifiedAt.current.set(symbol, now);

      notificationIdCounter.current += 1;
      const notification: Notification = {
        id: `${Date.now()}-${notificationIdCounter.current}`,
        type,
        symbol,
        message,
        timestamp: new Date(),
        read: false,
      };
      setNotifications((prev) => [notification, ...prev]);
      setActiveToasts((prev) => [...prev, notification]);
    },
    [],
  );

  const appendCompletedHistory = useCallback(
    (symbol: string, price?: number) => {
      const rec = recommendationsRef.current.find((r) => r.symbol === symbol);
      if (!rec) return;

      const finalPrice = price ?? rec.livePrice ?? rec.currentPrice;
      setRecommendationHistory((prevHistory) => {
        const exists = prevHistory.some(
          (h) =>
            h.symbol === rec.symbol &&
            h.timestamp.getTime() === rec.timestamp.getTime(),
        );
        if (exists) return prevHistory;

        return [
          {
            ...rec,
            livePrice: finalPrice,
            percentageChange:
              ((finalPrice - rec.currentPrice) / rec.currentPrice) * 100,
          },
          ...prevHistory,
        ];
      });
    },
    [],
  );

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleSSE = useCallback(
    (event: SSEEvent) => {
      if (!event.symbol) return;

      if (event.type === "TP_HIT") {
        const key = `sse-tp-${event.position_id}`;
        if (!completedRecommendations.current.has(key)) {
          completedRecommendations.current.add(key);
          addNotification(
            "target_hit",
            event.symbol,
            `🎯 Target hit $${event.price?.toFixed(2)} (${event.pnl?.toFixed(1)}%)`,
          );
          appendCompletedHistory(event.symbol, event.price);
        }
      } else if (event.type === "SL_HIT") {
        const key = `sse-sl-${event.position_id}`;
        if (!completedRecommendations.current.has(key)) {
          completedRecommendations.current.add(key);
          addNotification(
            "stop_loss_hit",
            event.symbol,
            `Stop loss hit at $${event.price?.toFixed(2)} (${event.pnl?.toFixed(1)}% loss)`,
          );
          appendCompletedHistory(event.symbol, event.price);
        }
      } else if (event.type === "FILL") {
        addNotification(
          "new_recommendation",
          event.symbol,
          `Filled at $${event.price?.toFixed(2)}`,
        );
      } else if (event.type === "PRICE_UPDATE" && event.price && event.symbol) {
        setStockRecommendations((prev) =>
          prev.map((rec) =>
            rec.symbol === event.symbol
              ? { ...rec, livePrice: event.price }
              : rec,
          ),
        );
      }
    },
    [addNotification, appendCompletedHistory],
  );

  useSSE(handleSSE);

  const markAsRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
    );
  };

  const removeToast = (id: string) => {
    setActiveToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const refreshLivePrices = useCallback(async () => {
    const currentRecs = recommendationsRef.current;
    if (!currentRecs.length) return;
    const updatedRecs = await Promise.all(
      currentRecs.map((rec) => updateRecommendationWithLivePrice(rec)),
    );

    recommendationsRef.current = updatedRecs;
    setStockRecommendations(updatedRecs);
    setSelectedStock((prevSelected) => {
      if (!prevSelected) return updatedRecs[0] || null;
      const updated = updatedRecs.find((r) => r.symbol === prevSelected.symbol);
      // Keep the current selection if it still exists, don't switch to first
      return updated || prevSelected || null;
    });
  }, []);

  const loadRecommendationHistory = useCallback(async () => {
    try {
      const { API_BASE_URL } = await import("../constants");
      const response = await fetch(
        `${API_BASE_URL}/api/recommendations/history`,
      );
      if (!response.ok) return;
      const { history } = await response.json();
      if (Array.isArray(history) && history.length > 0) {
        // Filter for today's recommendations only
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const recommendationObjects: StockRecommendation[] = history
          .map((item: any) => {
            const timestamp = new Date(item.timestamp || Date.now());
            return {
              symbol: item.symbol,
              pattern: item.pattern || "Historical",
              recommendation: item.recommendation || "Unknown",
              confidence: item.confidence || 0,
              entryPrice: item.entry_price || item.currentPrice || 0,
              currentPrice: item.currentPrice || 0,
              targetPrice: item.target_price || 0,
              stopLoss: item.stop_loss || 0,
              timeframe: item.timeframe || "Historical",
              timestamp,
              livePrice: item.price || item.currentPrice || 0,
              percentageChange: item.percentageChange || 0,
              open: item.open || item.currentPrice || 0,
              previousClose: item.previousClose || item.currentPrice || 0,
              high: item.high || item.currentPrice || 0,
              low: item.low || item.currentPrice || 0,
              volume: item.volume || 0,
            };
          })
          .filter((rec) => rec.timestamp >= today);

        setRecommendationHistory((prev) => {
          const existingSymbols = new Set(
            prev.map((r) => `${r.symbol}-${r.timestamp.getTime()}`),
          );
          const newRecs = recommendationObjects.filter(
            (r) => !existingSymbols.has(`${r.symbol}-${r.timestamp.getTime()}`),
          );
          return [...newRecs, ...prev];
        });
      }
    } catch (error) {
      console.error("Failed to load recommendation history:", error);
    }
  }, []);

  const loadRecommendationsFromModel = useCallback(async () => {
    const latestRecs = await fetchModelRecommendations();
    if (!latestRecs.length) return;

    const previous = recommendationsRef.current;
    const previousSymbols = new Set(previous.map((rec) => rec.symbol));

    const mergedRecs = latestRecs.map((rec) => {
      const existing = previous.find(
        (prevRec) => prevRec.symbol === rec.symbol,
      );
      return existing ? { ...existing, ...rec } : rec;
    });

    const newSymbols = latestRecs
      .filter((rec) => !previousSymbols.has(rec.symbol))
      .map((rec) => rec.symbol);

    recommendationsRef.current = mergedRecs;
    setStockRecommendations(mergedRecs);

    setSelectedStock((prevSelected) => {
      if (!prevSelected) return mergedRecs[0] || null;
      const updatedSelection = mergedRecs.find(
        (rec) => rec.symbol === prevSelected.symbol,
      );
      return updatedSelection || prevSelected;
    });

    if (newSymbols.length > 0) {
      const newestSymbol = newSymbols[0];
      const newestRec = mergedRecs.find((rec) => rec.symbol === newestSymbol);
      addNotification(
        "new_recommendation",
        newestSymbol,
        newestRec
          ? `Entry at $${newestRec.currentPrice.toFixed(2)}`
          : "New opportunity detected",
      );
      setNewlyAddedSymbol(newestSymbol);
      setTimeout(() => setNewlyAddedSymbol(null), 600);
    }

    await refreshLivePrices();

    isInitialized.current = true;
  }, [refreshLivePrices, addNotification]);

  useEffect(() => {
    recommendationsRef.current = stockRecommendations;
  }, [stockRecommendations]);

  useEffect(() => {
    let isMounted = true;

    const initialize = async () => {
      await loadRecommendationHistory();
      await loadRecommendationsFromModel();
    };

    initialize();

    const recommendationInterval = setInterval(() => {
      if (!isMounted) return;
      loadRecommendationsFromModel();
    }, 60000);

    const priceInterval = setInterval(() => {
      if (!isMounted) return;
      refreshLivePrices();
    }, 30000);

    return () => {
      isMounted = false;
      clearInterval(recommendationInterval);
      clearInterval(priceInterval);
    };
  }, [
    loadRecommendationHistory,
    loadRecommendationsFromModel,
    refreshLivePrices,
  ]);

  useEffect(() => {
    if (!selectedStock) return;

    (async () => {
      const updated = await updateRecommendationWithLivePrice(selectedStock);
      recommendationsRef.current = recommendationsRef.current.map((rec) =>
        rec.symbol === updated.symbol ? { ...rec, ...updated } : rec,
      );
      setStockRecommendations(recommendationsRef.current);
      setSelectedStock(updated);
    })();
  }, [selectedStock?.symbol]);

  useEffect(() => {
    const checkCompletions = () => {
      if (!isInitialized.current) return;

      const currentRecs = recommendationsRef.current;
      if (!currentRecs.length) return;

      const remaining: StockRecommendation[] = [];
      let hasRemovals = false;

      currentRecs.forEach((rec) => {
        const price = rec.livePrice || rec.currentPrice;
        const prevPrice = previousPrices.current.get(rec.symbol);

        previousPrices.current.set(rec.symbol, price);

        const crossedTargetUp =
          prevPrice !== undefined &&
          prevPrice < rec.targetPrice &&
          price >= rec.targetPrice;
        const crossedStopDown =
          prevPrice !== undefined &&
          prevPrice > rec.stopLoss &&
          price <= rec.stopLoss;

        if (crossedTargetUp) {
          const key = `${rec.symbol}-${rec.timestamp.getTime()}`;
          if (!completedRecommendations.current.has(key)) {
            completedRecommendations.current.add(key);
            hasRemovals = true;
            addNotification(
              "target_hit",
              rec.symbol,
              `🎯 Target $${price.toFixed(2)}`,
            );

            setRecommendationHistory((prevHistory) => {
              const exists = prevHistory.some(
                (h) =>
                  h.symbol === rec.symbol &&
                  h.timestamp.getTime() === rec.timestamp.getTime(),
              );

              if (!exists) {
                return [
                  {
                    ...rec,
                    livePrice: price,
                    percentageChange:
                      ((price - rec.currentPrice) / rec.currentPrice) * 100,
                  },
                  ...prevHistory,
                ];
              }
              return prevHistory;
            });
          }
        } else if (crossedStopDown) {
          const key = `${rec.symbol}-${rec.timestamp.getTime()}`;
          if (!completedRecommendations.current.has(key)) {
            completedRecommendations.current.add(key);
            hasRemovals = true;
            addNotification(
              "stop_loss_hit",
              rec.symbol,
              `Stop Loss at $${price.toFixed(2)}`,
            );

            setRecommendationHistory((prevHistory) => {
              const exists = prevHistory.some(
                (h) =>
                  h.symbol === rec.symbol &&
                  h.timestamp.getTime() === rec.timestamp.getTime(),
              );

              if (!exists) {
                return [
                  {
                    ...rec,
                    livePrice: price,
                    percentageChange:
                      ((price - rec.currentPrice) / rec.currentPrice) * 100,
                  },
                  ...prevHistory,
                ];
              }
              return prevHistory;
            });
          }
        } else {
          remaining.push(rec);
        }
      });

      if (hasRemovals) {
        recommendationsRef.current = remaining;
        setStockRecommendations(remaining);
        setSelectedStock((prevSelected) => {
          if (!prevSelected) return remaining[0] || null;
          const stillExists = remaining.find(
            (rec) => rec.symbol === prevSelected.symbol,
          );
          return stillExists || prevSelected;
        });
      }
    };

    const completionInterval = setInterval(checkCompletions, 15000);
    return () => clearInterval(completionInterval);
  }, [addNotification]);
  const handleSort = (column: SortColumn) => {
    if (sortColumn === column) {
      if (sortDirection === "asc") {
        setSortDirection("desc");
      } else {
        setSortColumn(null);
        setSortDirection("asc");
      }
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  const handleSelectStock = (stock: StockRecommendation) => {
    setSelectedStock(stock);
  };

  const filteredRecommendations = stockRecommendations.filter((rec) =>
    rec.symbol.toLowerCase().includes(searchTicker.toLowerCase()),
  );

  const sortedRecommendations = [...filteredRecommendations].sort((a, b) => {
    if (!sortColumn) return 0;

    let aValue: number | string;
    let bValue: number | string;

    switch (sortColumn) {
      case "ticker":
        aValue = a.symbol;
        bValue = b.symbol;
        break;
      case "time":
      case "timestamp":
        aValue = a.timestamp.getTime();
        bValue = b.timestamp.getTime();
        break;
      case "current":
        aValue = a.livePrice || a.currentPrice;
        bValue = b.livePrice || b.currentPrice;
        break;
      case "entry":
        aValue = a.entryPrice;
        bValue = b.entryPrice;
        break;
      case "target":
        aValue = a.targetPrice;
        bValue = b.targetPrice;
        break;
      case "stop":
        aValue = a.stopLoss;
        bValue = b.stopLoss;
        break;
      default:
        return 0;
    }

    if (aValue < bValue) return sortDirection === "asc" ? -1 : 1;
    if (aValue > bValue) return sortDirection === "asc" ? 1 : -1;
    return 0;
  });

  const toggleChartExpand = () => {
    setIsChartExpanded(!isChartExpanded);
  };

  return (
    <div className="flex flex-col h-screen w-full trading-bg text-white trading-font overflow-hidden">
      {!isChartExpanded && (
        <Header
          notifications={notifications}
          onMarkAllRead={markAllRead}
          onMarkAsRead={markAsRead}
        />
      )}

      {}
      <div className="fixed top-4 right-4 z-[60] flex flex-col-reverse gap-2">
        {activeToasts.map((toast) => (
          <ToastNotification
            key={toast.id}
            notification={toast}
            onClose={() => removeToast(toast.id)}
          />
        ))}
      </div>

      <main className="flex h-[calc(100vh-48px)] relative overflow-hidden">
        {}
        {!isChartExpanded && (
          <aside className="w-[25%] min-w-[380px] max-w-[500px] px-3 py-3 trading-bg-darker trading-border border-r flex flex-col h-full">
            {}
            <div className="mb-3">
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search ticker..."
                  value={searchTicker}
                  onChange={(e) => setSearchTicker(e.target.value)}
                  className="w-full bg-black text-white text-sm px-4 py-2 pl-10 rounded border trading-border focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500 transition-colors"
                />
                <svg
                  className="w-4 h-4 text-orange-500 absolute left-3 top-1/2 -translate-y-1/2"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                {searchTicker && (
                  <button
                    onClick={() => setSearchTicker("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-orange-500 hover:text-white transition-colors"
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-700 scrollbar-track-gray-900">
              {stockRecommendations.length === 0 ? (
                <div className="text-center py-8 text-gray-400 text-sm">
                  <div className="mb-2">
                    <svg
                      className="w-12 h-12 mx-auto opacity-50"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1}
                        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                      />
                    </svg>
                  </div>
                  Analyzing markets...
                </div>
              ) : sortedRecommendations.length === 0 ? (
                <div className="text-center py-8 text-gray-400 text-sm">
                  <div className="mb-2">
                    <svg
                      className="w-12 h-12 mx-auto opacity-50"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                      />
                    </svg>
                  </div>
                  No tickers found matching &quot;{searchTicker}&quot;
                </div>
              ) : (
                <StockRecommendationsTable
                  recommendations={sortedRecommendations}
                  selectedStock={selectedStock}
                  sortColumn={sortColumn}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                  onSelectStock={handleSelectStock}
                  newlyAddedSymbol={newlyAddedSymbol}
                />
              )}
            </div>

            {}
            <div className="mt-3 pt-3 border-t trading-border">
              <button
                onClick={() => setIsHistoryModalOpen(true)}
                className="w-full bg-orange-600 hover:bg-orange-700 text-white py-2 px-4 rounded text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                Completed History ({recommendationHistory.length})
              </button>
            </div>
          </aside>
        )}

        {}
        <div
          className={`flex flex-col overflow-hidden ${
            isChartExpanded ? "w-full" : "flex-1"
          }`}
        >
          {selectedStock ? (
            <StockDetailsPanel
              stock={selectedStock}
              isExpanded={isChartExpanded}
              onToggleExpand={toggleChartExpand}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center text-gray-400">
              <div className="text-center">
                <svg
                  className="w-16 h-16 mx-auto opacity-50 mb-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1}
                    d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                  />
                </svg>
                <p className="text-lg">Select a stock to view analysis</p>
              </div>
            </div>
          )}
        </div>

        {}
        {!isChartExpanded && (
          <aside className="w-[25%] min-w-[380px] max-w-[500px] p-3 trading-bg-darker trading-border border-l overflow-hidden flex flex-col">
            <PortfolioMetricsSidebar
              recommendations={stockRecommendations}
              onSelectStock={handleSelectStock}
            />
          </aside>
        )}
      </main>

      {}
      <RecommendationHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        history={recommendationHistory}
      />
    </div>
  );
}
