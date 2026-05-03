"use client";

import { useState, useMemo, useEffect } from "react";
import { StockRecommendation, SortColumn, SortDirection } from "../types";
import { COMPANY_NAMES } from "../constants";
import { formatPrice, formatTimestamp } from "../utils/portfolioCalculations";

interface RecommendationHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  history: StockRecommendation[];
}

export default function RecommendationHistoryModal({
  isOpen,
  onClose,
  history,
}: RecommendationHistoryModalProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState<
    "all" | "target" | "stopLoss"
  >("all");
  const [dateFilter, setDateFilter] = useState<
    "all" | "today" | "week" | "month"
  >("today");
  const [sortColumn, setSortColumn] = useState<SortColumn>("timestamp");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [isAnimating, setIsAnimating] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIsAnimating(true);
    }
  }, [isOpen]);

  const handleClose = () => {
    setIsAnimating(false);

    setTimeout(() => {
      onClose();
    }, 300);
  };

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

  const filteredAndSortedHistory = useMemo(() => {
    let filtered = [...history];

    const isCompleted = (rec: StockRecommendation) => {
      const currentPrice = rec.livePrice || rec.currentPrice;
      return currentPrice >= rec.targetPrice || currentPrice <= rec.stopLoss;
    };

    filtered = filtered.filter(isCompleted);

    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (rec) =>
          rec.symbol.toLowerCase().includes(searchLower) ||
          COMPANY_NAMES[rec.symbol]?.toLowerCase().includes(searchLower),
      );
    }

    if (outcomeFilter !== "all") {
      filtered = filtered.filter((rec) => {
        const currentPrice = rec.livePrice || rec.currentPrice;
        if (outcomeFilter === "target") {
          return currentPrice >= rec.targetPrice;
        }
        return currentPrice <= rec.stopLoss;
      });
    }

    if (dateFilter !== "all") {
      const now = new Date();
      const filterDate = new Date();

      switch (dateFilter) {
        case "today":
          filterDate.setHours(0, 0, 0, 0);
          break;
        case "week":
          filterDate.setDate(now.getDate() - 7);
          break;
        case "month":
          filterDate.setMonth(now.getMonth() - 1);
          break;
      }

      filtered = filtered.filter((rec) => rec.timestamp >= filterDate);
    }

    if (sortColumn) {
      filtered.sort((a, b) => {
        let aValue: number | string;

        let bValue: number | string;

        switch (sortColumn) {
          case "ticker":
            aValue = a.symbol;
            bValue = b.symbol;
            break;
          case "timestamp":
            aValue = a.timestamp.getTime();
            bValue = b.timestamp.getTime();
            break;
          case "current":
            aValue = a.livePrice || a.currentPrice;
            bValue = b.livePrice || b.currentPrice;
            break;
          case "entry":
            aValue = a.currentPrice;
            bValue = b.currentPrice;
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
    }

    return filtered;
  }, [
    history,
    searchTerm,
    outcomeFilter,
    dateFilter,
    sortColumn,
    sortDirection,
  ]);

  const getSortIndicator = (column: SortColumn) => {
    if (sortColumn !== column) return "↕";
    return sortDirection === "asc" ? "↑" : "↓";
  };

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center transition-all duration-300 ease-in-out ${
        isAnimating
          ? "bg-black/70 backdrop-blur-sm"
          : "bg-black/0 backdrop-blur-none"
      }`}
      onClick={handleClose}
    >
      <div
        className={`bg-black rounded-lg shadow-2xl w-[95%] max-w-7xl max-h-[90vh] flex flex-col border border-orange-600 transition-all duration-300 ease-in-out transform ${
          isAnimating
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 translate-y-4"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {}
        <div className="flex items-center justify-between p-4 border-b border-orange-600/50">
          <div>
            <h2 className="text-xl font-semibold text-orange-500 uppercase">
              Completed Recommendations
            </h2>
            <p className="text-xs text-gray-400 mt-1">
              Showing {filteredAndSortedHistory.length} of {history.length}{" "}
              recommendations that hit target or stop loss
            </p>
          </div>
          <button
            onClick={handleClose}
            className="text-gray-400 hover:text-orange-500 transition-colors p-2"
          >
            <svg
              className="w-6 h-6"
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
        </div>

        {}
        <div className="p-4 border-b border-orange-600/50 bg-gray-900/50 space-y-3">
          {}
          <div className="flex items-center gap-2">
            <label className="text-gray-400 text-sm min-w-[80px]">
              Search:
            </label>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by ticker or company name..."
              className="flex-1 bg-black border border-orange-600 rounded px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500"
            />
          </div>

          {}
          <div className="flex items-center gap-4">
            {}
            <div className="flex items-center gap-2">
              <label className="text-gray-400 text-sm min-w-[80px]">
                Outcome:
              </label>
              <select
                value={outcomeFilter}
                onChange={(e) =>
                  setOutcomeFilter(
                    e.target.value as "all" | "target" | "stopLoss",
                  )
                }
                className="bg-black border border-orange-600 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
              >
                <option value="all">All Outcomes</option>
                <option value="target">Hit Target</option>
                <option value="stopLoss">Hit Stop Loss</option>
              </select>
            </div>

            {}
            <div className="flex items-center gap-2">
              <label className="text-gray-400 text-sm">Date:</label>
              <select
                value={dateFilter === "all" ? "today" : dateFilter}
                onChange={(e) =>
                  setDateFilter(
                    e.target.value as "all" | "today" | "week" | "month",
                  )
                }
                className="bg-black border border-orange-600 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
              >
                <option value="today">Today</option>
                <option value="week">Past 7 Days</option>
              </select>
            </div>

            {}
            {(searchTerm || outcomeFilter !== "all") && (
              <button
                onClick={() => {
                  setSearchTerm("");
                  setOutcomeFilter("all");
                }}
                className="ml-auto text-sm text-orange-400 hover:text-orange-300 transition-colors"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        {}
        <div className="flex-1 overflow-auto min-h-[500px]">
          {filteredAndSortedHistory.length === 0 ? (
            <div className="flex items-center justify-center h-full min-h-[500px] text-gray-500">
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
                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
                <p className="text-lg mb-2">
                  {history.length === 0
                    ? "No completed recommendations yet"
                    : "No recommendations match your filters"}
                </p>
                {history.length === 0 && (
                  <p className="text-sm text-gray-600">
                    Recommendations will appear here when they hit their target
                    price or stop loss
                  </p>
                )}
              </div>
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-gray-900 z-10">
                <tr className="border-b border-orange-600/50 text-orange-500 uppercase">
                  <th
                    className="text-left p-2 cursor-pointer hover:bg-gray-700 transition-colors"
                    onClick={() => handleSort("ticker")}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>TICKER</span>
                      <span className="text-gray-500 text-[10px]">
                        {getSortIndicator("ticker")}
                      </span>
                    </div>
                  </th>
                  <th
                    className="text-left p-2 cursor-pointer hover:bg-gray-700 transition-colors"
                    onClick={() => handleSort("timestamp")}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>TIMESTAMP</span>
                      <span className="text-gray-500 text-[10px]">
                        {getSortIndicator("timestamp")}
                      </span>
                    </div>
                  </th>
                  <th className="text-center p-2">CONFIDENCE</th>
                  <th
                    className="text-center p-2 cursor-pointer hover:bg-gray-700 transition-colors"
                    onClick={() => handleSort("entry")}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>ENTRY</span>
                      <span className="text-gray-500 text-[10px]">
                        {getSortIndicator("entry")}
                      </span>
                    </div>
                  </th>
                  <th
                    className="text-center p-2 cursor-pointer hover:bg-gray-700 transition-colors"
                    onClick={() => handleSort("target")}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>TARGET</span>
                      <span className="text-gray-500 text-[10px]">
                        {getSortIndicator("target")}
                      </span>
                    </div>
                  </th>
                  <th
                    className="text-center p-2 cursor-pointer hover:bg-gray-700 transition-colors"
                    onClick={() => handleSort("stop")}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>STOP LOSS</span>
                      <span className="text-gray-500 text-[10px]">
                        {getSortIndicator("stop")}
                      </span>
                    </div>
                  </th>
                  <th className="text-center p-2">TIMEFRAME</th>
                  <th className="text-center p-2">OUTCOME</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedHistory.map((rec, index) => {
                  const currentPrice = rec.livePrice || rec.currentPrice;

                  let outcome: "target" | "stopLoss" | "active" = "active";
                  if (currentPrice >= rec.targetPrice) {
                    outcome = "target";
                  } else if (currentPrice <= rec.stopLoss) {
                    outcome = "stopLoss";
                  }

                  return (
                    <tr
                      key={`${rec.symbol}-${rec.timestamp.getTime()}-${index}`}
                      className="border-b border-orange-900/30 hover:bg-gray-900/50 transition-colors"
                    >
                      <td className="p-2 text-center">
                        <div className="font-semibold text-orange-500 font-mono">
                          {rec.symbol}
                        </div>
                        <div className="text-[10px] text-gray-500 truncate max-w-[120px] mx-auto">
                          {COMPANY_NAMES[rec.symbol] || "Unknown"}
                        </div>
                      </td>
                      <td className="p-2 text-gray-400 text-center">
                        {formatTimestamp(rec.timestamp)}
                      </td>
                      <td className="p-2 text-center">
                        <span
                          className={`${
                            rec.confidence >= 80
                              ? "text-green-400"
                              : rec.confidence >= 60
                                ? "text-yellow-400"
                                : "text-red-400"
                          }`}
                        >
                          {(rec.confidence >= 1
                            ? rec.confidence
                            : rec.confidence * 100
                          ).toFixed(1)}
                          %
                        </span>
                      </td>
                      <td className="p-2 text-center">
                        <div className="text-gray-300">
                          {formatPrice(rec.entryPrice)}
                        </div>
                      </td>
                      <td className="p-2 text-center">
                        <div className="text-green-400">
                          {formatPrice(rec.targetPrice)}
                        </div>
                        <div className="text-[10px] text-gray-500">
                          +
                          {(
                            ((rec.targetPrice - rec.currentPrice) /
                              rec.currentPrice) *
                            100
                          ).toFixed(1)}
                          %
                        </div>
                      </td>
                      <td className="p-2 text-center">
                        <div className="text-red-400">
                          {formatPrice(rec.stopLoss)}
                        </div>
                        <div className="text-[10px] text-gray-500">
                          -
                          {(
                            ((rec.currentPrice - rec.stopLoss) /
                              rec.currentPrice) *
                            100
                          ).toFixed(1)}
                          %
                        </div>
                      </td>
                      <td className="p-2 text-gray-400 text-center text-[10px]">
                        {rec.timeframe}
                      </td>
                      <td className="p-2 text-center">
                        {outcome === "target" ? (
                          <span className="px-2 py-1 rounded text-[10px] font-semibold bg-green-500/20 text-green-400">
                            TARGET HIT
                          </span>
                        ) : outcome === "stopLoss" ? (
                          <span className="px-2 py-1 rounded text-[10px] font-semibold bg-red-500/20 text-red-400">
                            STOP LOSS
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded text-[10px] font-semibold bg-gray-500/20 text-gray-400">
                            ACTIVE
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
