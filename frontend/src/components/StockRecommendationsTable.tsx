"use client";

import { StockRecommendation, SortColumn, SortDirection } from "../types";
import { formatPrice, formatTimestamp } from "../utils/portfolioCalculations";
import RollingNumber from "./RollingNumber";
import FlashingPrice from "./FlashingPrice";

interface StockRecommendationsTableProps {
  recommendations: StockRecommendation[];
  selectedStock: StockRecommendation | null;
  sortColumn: SortColumn | null;
  sortDirection: SortDirection;
  onSort: (column: SortColumn) => void;
  onSelectStock: (stock: StockRecommendation) => void;
  newlyAddedSymbol?: string | null;
}

function formatSignalTimestamp(rec: StockRecommendation): string {
  if (!rec.signalDate) {
    return formatTimestamp(rec.timestamp);
  }

  const [year, month, day] = rec.signalDate.split("-");
  const shortYear = year?.slice(2) || "--";
  const dateStr = `${day || "--"}/${month || "--"}/${shortYear}`;

  if (rec.signalTime) {
    return `${dateStr}\n${rec.signalTime}`;
  }

  const fallbackTime =
    formatTimestamp(rec.timestamp).split("\n")[1] || "--:--:--";
  return `${dateStr}\n${fallbackTime}`;
}

export default function StockRecommendationsTable({
  recommendations,
  selectedStock,
  sortColumn,
  sortDirection,
  onSort,
  onSelectStock,
}: StockRecommendationsTableProps) {
  if (recommendations.length === 0) {
    return (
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
    );
  }

  return (
    <table className="w-full text-xs">
      <thead className="sticky top-0 trading-bg-darker border-b-2 trading-border z-10">
        <tr>
          <th
            className="text-center py-1 px-0.5 trading-bg-darker text-orange-500 font-semibold cursor-pointer hover:text-orange-400 transition-colors text-xs"
            onClick={() => onSort("ticker")}
          >
            <div className="flex items-center justify-center gap-0.5">
              TICKER
              {sortColumn === "ticker" && (
                <span className="text-orange-400">
                  {sortDirection === "asc" ? "↑" : "↓"}
                </span>
              )}
            </div>
          </th>
          <th
            className="text-center py-1 px-0.5 trading-bg-darker text-orange-500 font-semibold cursor-pointer hover:text-orange-400 transition-colors text-xs"
            onClick={() => onSort("time")}
          >
            <div className="flex items-center justify-center gap-0.5">
              TIME
              {sortColumn === "time" && (
                <span className="text-orange-400">
                  {sortDirection === "asc" ? "↑" : "↓"}
                </span>
              )}
            </div>
          </th>
          <th className="text-center py-1 px-0.5 trading-bg-darker text-orange-500 font-semibold text-xs">
            CURRENT
          </th>
          <th
            className="text-center py-1 px-0.5 trading-bg-darker text-orange-500 font-semibold cursor-pointer hover:text-orange-400 transition-colors text-xs"
            onClick={() => onSort("entry")}
          >
            <div className="flex items-center justify-center gap-0.5">
              ENTRY
              {sortColumn === "entry" && (
                <span className="text-orange-400">
                  {sortDirection === "asc" ? "↑" : "↓"}
                </span>
              )}
            </div>
          </th>
          <th
            className="text-center py-1 px-0.5 trading-bg-darker text-orange-500 font-semibold cursor-pointer hover:text-orange-400 transition-colors text-xs"
            onClick={() => onSort("target")}
          >
            <div className="flex items-center justify-center gap-0.5">
              TARGET
              {sortColumn === "target" && (
                <span className="text-orange-400">
                  {sortDirection === "asc" ? "↑" : "↓"}
                </span>
              )}
            </div>
          </th>
          <th
            className="text-center py-1 px-0.5 trading-bg-darker text-orange-500 font-semibold cursor-pointer hover:text-orange-400 transition-colors text-xs"
            onClick={() => onSort("stop")}
          >
            <div className="flex items-center justify-center gap-0.5">
              STOP
              {sortColumn === "stop" && (
                <span className="text-orange-400">
                  {sortDirection === "asc" ? "↑" : "↓"}
                </span>
              )}
            </div>
          </th>
        </tr>
      </thead>
      <tbody>
        {recommendations.map((rec, index) => {
          const currentPrice = rec.livePrice || rec.currentPrice;

          return (
            <tr
              key={`${rec.symbol}-${index}`}
              onClick={() => onSelectStock(rec)}
              className={`border-b trading-border transition-colors cursor-pointer ${
                selectedStock?.symbol === rec.symbol
                  ? "bg-orange-900/30 hover:bg-orange-900/40"
                  : "hover:bg-gray-900/50"
              }`}
            >
              <td className="py-1 px-0.5 text-center">
                <span className="text-orange-500 font-medium text-xs">
                  {rec.symbol}
                </span>
              </td>

              <td className="py-1 px-0.5 text-center">
                <div className="text-white font-mono text-[9px] whitespace-pre-line leading-tight">
                  {formatSignalTimestamp(rec)}
                </div>
              </td>

              <td className="py-1 px-0.5 text-center">
                <div className="text-white font-mono font-medium text-xs">
                  <FlashingPrice
                    value={formatPrice(currentPrice)}
                    className="text-white font-mono font-medium text-xs"
                  />
                </div>
              </td>

              <td className="py-1 px-0.5 text-center">
                <div className="text-white font-mono text-xs">
                  <RollingNumber
                    value={formatPrice(rec.entryPrice || rec.currentPrice)}
                    className="text-white font-mono text-xs"
                  />
                </div>
              </td>

              <td className="py-1 px-0.5 text-center">
                <div className="text-green-500 font-mono text-xs">
                  <RollingNumber
                    value={formatPrice(rec.targetPrice)}
                    className="text-green-500 font-mono text-xs"
                  />
                </div>
              </td>

              <td className="py-1 px-0.5 text-center">
                <div className="text-red-500 font-mono text-xs">
                  <RollingNumber
                    value={formatPrice(rec.stopLoss)}
                    className="text-red-500 font-mono text-xs"
                  />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
