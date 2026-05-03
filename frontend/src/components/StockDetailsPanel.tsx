"use client";

import { StockRecommendation } from "../types";
import { COMPANY_NAMES } from "../constants";
import {
  formatPrice,
  getChangeColor,
  formatVolume,
} from "../utils/portfolioCalculations";
import PriceChart from "./PriceChart";
import StockNewsPanel from "./StockNewsPanel";
import RollingNumber from "./RollingNumber";
import FlashingPrice from "./FlashingPrice";

interface StockDetailsPanelProps {
  stock: StockRecommendation;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

export default function StockDetailsPanel({
  stock,
  isExpanded = false,
  onToggleExpand,
}: StockDetailsPanelProps) {
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="p-2 trading-bg-darker border-b trading-border">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-white">{stock.symbol}</h2>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              {COMPANY_NAMES[stock.symbol] ?? "Unknown Company"}
            </p>
          </div>

          {}
          <div className="flex-1 flex items-center justify-center gap-4 px-4">
            <div className="text-center">
              <div className="text-[10px] text-orange-500 mb-0.5">OPEN</div>
              <div className="text-xs font-mono text-white">
                {formatPrice(stock.open)}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[10px] text-orange-500 mb-0.5">CLOSE</div>
              <div className="text-xs font-mono text-white">
                {formatPrice(stock.previousClose)}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[10px] text-orange-500 mb-0.5">HIGH</div>
              <div className="text-xs font-mono text-white">
                {formatPrice(stock.high)}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[10px] text-orange-500 mb-0.5">LOW</div>
              <div className="text-xs font-mono text-white">
                {formatPrice(stock.low)}
              </div>
            </div>
            <div className="text-center">
              <div className="text-[10px] text-orange-500 mb-0.5">VOLUME</div>
              <div className="text-xs font-mono text-white">
                {formatVolume(stock.volume)}
              </div>
            </div>
          </div>

          <div className="flex-1 text-right">
            <div className="text-2xl font-bold text-white font-mono inline-block min-w-[6rem]">
              <FlashingPrice
                value={formatPrice(stock.livePrice || stock.currentPrice)}
                className="text-2xl font-bold text-white font-mono"
              />
            </div>
            {stock.percentageChange !== undefined &&
              stock.change !== undefined && (
                <div
                  className={`text-sm font-mono ${getChangeColor(
                    stock.percentageChange,
                  )}`}
                >
                  {stock.change > 0 ? "+" : ""}
                  {stock.change.toFixed(2)} ({stock.percentageChange.toFixed(2)}
                  %)
                </div>
              )}
          </div>
        </div>

        <div className="grid grid-cols-6 gap-2 mt-2">
          <div className="trading-bg rounded p-1.5 border trading-border">
            <div className="text-[10px] text-orange-500 mb-0.5">ENTRY</div>
            <div className="flex flex-col gap-1">
              <RollingNumber
                value={formatPrice(stock.entryPrice || stock.currentPrice)}
                className="text-sm font-mono text-white font-bold"
              />
              <div
                className={`text-xs font-mono ${
                  (stock.livePrice || stock.currentPrice) >=
                  (stock.entryPrice || stock.currentPrice)
                    ? "text-green-500"
                    : "text-red-500"
                }`}
              >
                {(stock.livePrice || stock.currentPrice) -
                  (stock.entryPrice || stock.currentPrice) >=
                0
                  ? "+"
                  : ""}
                {(
                  (((stock.livePrice || stock.currentPrice) -
                    (stock.entryPrice || stock.currentPrice)) /
                    (stock.entryPrice || stock.currentPrice)) *
                  100
                ).toFixed(1)}
                %
              </div>
            </div>
          </div>
          <div className="trading-bg rounded p-1.5 border trading-border">
            <div className="text-[10px] text-orange-500 mb-0.5">TARGET</div>
            <div className="flex flex-col gap-1">
              <RollingNumber
                value={formatPrice(stock.targetPrice)}
                className="text-sm font-mono text-white font-bold"
              />
              <div className="text-xs text-green-500 font-mono">
                {stock.targetPrice - (stock.livePrice || stock.currentPrice) >=
                0
                  ? "+"
                  : ""}
                {(
                  ((stock.targetPrice -
                    (stock.livePrice || stock.currentPrice)) /
                    (stock.livePrice || stock.currentPrice)) *
                  100
                ).toFixed(1)}
                %
              </div>
            </div>
          </div>
          <div className="trading-bg rounded p-1.5 border trading-border">
            <div className="text-[10px] text-orange-500 mb-0.5">STOP LOSS</div>
            <div className="flex flex-col gap-1">
              <RollingNumber
                value={formatPrice(stock.stopLoss)}
                className="text-sm font-mono text-white font-bold"
              />
              <div className="text-xs text-red-500 font-mono">
                {stock.stopLoss - (stock.livePrice || stock.currentPrice) >= 0
                  ? "+"
                  : ""}
                {(
                  ((stock.stopLoss - (stock.livePrice || stock.currentPrice)) /
                    (stock.livePrice || stock.currentPrice)) *
                  100
                ).toFixed(1)}
                %
              </div>
            </div>
          </div>
          <div className="trading-bg rounded p-1.5 border trading-border">
            <div
              className="text-[10px] text-orange-500 mb-0.5 cursor-help"
              title="Model Score = predicted_return × confidence. Used for ranking only — higher means stronger signal relative to other stocks today."
            >
              MODEL SCORE
            </div>
            <div className="flex flex-col gap-1">
              <RollingNumber
                value={stock.confidence.toFixed(4)}
                className="text-sm font-mono text-white font-bold"
              />
              <div
                className={`text-xs font-mono ${
                  stock.predictedReturn !== undefined &&
                  stock.predictedReturn > 0
                    ? "text-green-400"
                    : "text-red-400"
                }`}
              >
                {stock.predictedReturn !== undefined
                  ? `${stock.predictedReturn > 0 ? "+" : ""}${(stock.predictedReturn * 100).toFixed(1)}%`
                  : stock.recommendation}
              </div>
            </div>
          </div>
          <div className="trading-bg rounded p-1.5 border trading-border">
            <div className="text-[10px] text-orange-500 mb-0.5">
              RISK/REWARD
            </div>
            <div className="flex flex-col gap-1">
              <RollingNumber
                value={(
                  (stock.targetPrice -
                    (stock.entryPrice || stock.currentPrice)) /
                  ((stock.entryPrice || stock.currentPrice) - stock.stopLoss)
                ).toFixed(2)}
                className="text-sm font-mono text-white font-bold"
              />
            </div>
          </div>
          <div className="trading-bg rounded p-1.5 border trading-border">
            <div className="text-[10px] text-orange-500 mb-0.5">ATR</div>
            <div className="flex flex-col gap-1">
              <RollingNumber
                value={
                  stock.atr !== undefined && stock.atr !== null
                    ? stock.atr.toFixed(2)
                    : "N/A"
                }
                className="text-sm font-mono text-white font-bold"
              />
              <div className="text-xs text-gray-400 font-mono">Avg Range</div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col overflow-hidden relative">
        {onToggleExpand && (
          <button
            onClick={onToggleExpand}
            className="absolute top-2 right-2 z-10 bg-black/90 hover:bg-orange-900 text-orange-500 p-2 rounded border border-orange-600 transition-colors"
            title={isExpanded ? "Exit fullscreen" : "Expand chart"}
          >
            {isExpanded ? (
              <svg
                className="w-5 h-5"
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
            ) : (
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"
                />
              </svg>
            )}
          </button>
        )}
        {isExpanded ? (
          <div className="absolute inset-0">
            <PriceChart symbol={stock.symbol} isExpanded={isExpanded} />
          </div>
        ) : (
          <>
            <div className="flex-1 relative">
              <PriceChart symbol={stock.symbol} isExpanded={isExpanded} />
            </div>
            <div className="h-64 flex-shrink-0 border-t trading-border">
              <StockNewsPanel symbol={stock.symbol} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
