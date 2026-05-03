"use client";

import { Pie } from "react-chartjs-2";
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
  TooltipItem,
} from "chart.js";
import {
  StockRecommendation,
  PortfolioAllocation,
  PortfolioMetrics,
} from "../types";
import {
  calculatePortfolioAllocation,
  calculatePortfolioMetrics,
  RiskProfile,
} from "../utils/portfolioCalculations";
import { STOCK_SECTORS } from "../constants";
import RollingNumber from "./RollingNumber";
import { useEffect, useRef, useState } from "react";

ChartJS.register(ArcElement, Tooltip, Legend);

interface PortfolioMetricsSidebarProps {
  recommendations: StockRecommendation[];
  onSelectStock?: (stock: StockRecommendation) => void;
}

export default function PortfolioMetricsSidebar({
  recommendations,
  onSelectStock,
}: PortfolioMetricsSidebarProps) {
  const [riskLevel, setRiskLevel] = useState<"low" | "medium" | "high">(
    "medium",
  );
  const [allocations, setAllocations] = useState<PortfolioAllocation[]>([]);
  const [metrics, setMetrics] = useState<PortfolioMetrics>({
    expectedReturn: 0,
    variance: 0,
    sharpeRatio: 0,
    beta: 0,
  });
  const [loading, setLoading] = useState(true);
  const lastAllocationKey = useRef<string | null>(null);

  const buildAllocationKey = (items: StockRecommendation[]) =>
    [
      items
        .map((rec) =>
          [rec.symbol, rec.entryPrice, rec.targetPrice, rec.stopLoss].join("|"),
        )
        .sort()
        .join(";"),
      riskLevel,
    ]
      .join(":::");

  useEffect(() => {
    const currentCount = recommendations.length;

    const fetchAllocations = async () => {
      setLoading(true);
      try {
        const newAllocations = await calculatePortfolioAllocation(
          recommendations,
          riskLevel,
        );
        setAllocations(newAllocations);
      } catch (error) {
        console.error("Error calculating portfolio allocation:", error);
      } finally {
        setLoading(false);
      }
    };

    if (currentCount > 0) {
      const key = buildAllocationKey(recommendations);
      if (key !== lastAllocationKey.current) {
        lastAllocationKey.current = key;
        fetchAllocations();
      }
    } else {
      lastAllocationKey.current = null;
      setAllocations([]);
      setLoading(false);
    }
  }, [recommendations, riskLevel]);

  useEffect(() => {
    const currentCount = recommendations.length;

    const fetchMetrics = async () => {
      try {
        const newMetrics = await calculatePortfolioMetrics(
          recommendations,
          riskLevel,
        );
        setMetrics(newMetrics);
      } catch (error) {
        console.error("Error calculating portfolio metrics:", error);
      }
    };

    if (currentCount > 0) {
      fetchMetrics();
    } else {
      setMetrics({
        expectedReturn: 0,
        variance: 0,
        sharpeRatio: 0,
        beta: 0,
      });
    }
  }, [recommendations, riskLevel]);

  const calculateSectorAllocation = () => {
    const sectorMap = new Map<string, number>();

    allocations.forEach((item) => {
      const sector = STOCK_SECTORS[item.symbol] || "Other";
      const current = sectorMap.get(sector) || 0;
      sectorMap.set(sector, current + item.allocation);
    });

    return Array.from(sectorMap.entries())
      .map(([sector, allocation]) => ({
        sector,
        allocation,
      }))
      .sort((a, b) => b.allocation - a.allocation);
  };

  const sectorAllocations = calculateSectorAllocation();

  const calculateAverageRiskReward = () => {
    if (recommendations.length === 0) return "N/A";

    let total = 0;
    let count = 0;

    recommendations.forEach((rec) => {
      const downside = rec.currentPrice - rec.stopLoss;
      if (downside <= 0) return;
      const upside = rec.targetPrice - rec.currentPrice;
      total += upside / downside;
      count += 1;
    });

    if (count === 0) return "N/A";

    return (total / count).toFixed(2);
  };

  const averageRiskReward = calculateAverageRiskReward();

  const colors = [
    "#ff6600",
    "#ff9933",
    "#ffcc00",
    "#ff3300",
    "#ff0000",
    "#cc6600",
    "#ff8800",
    "#ffaa00",
    "#ff5500",
    "#ff7700",
    "#ffbb00",
    "#ff4400",
    "#ff6633",
    "#ff9966",
    "#ffcc66",
    "#ff3366",
  ];

  const sectorColors = {
    Technology: "#ff6600",
    Financials: "#ff9933",
    "Real Estate": "#ffcc00",
    "Consumer Discretionary": "#ff3300",
    Healthcare: "#ff0000",
    Energy: "#cc6600",
    Industrials: "#ff8800",
    "Consumer Staples": "#ffaa00",
    Utilities: "#ff5500",
    "Communication Services": "#ff7700",
    Other: "#ff4400",
  };

  const pieData = {
    labels: allocations.map((item) => item.symbol),
    datasets: [
      {
        data: allocations.map((item) => item.allocation),
        backgroundColor: colors.slice(0, allocations.length),
        borderColor: "#000000",
        borderWidth: 2,
      },
    ],
  };

  const pieOptions = {
    responsive: true,
    maintainAspectRatio: true,
    plugins: {
      legend: {
        display: false,
      },
      tooltip: {
        callbacks: {
          label: function (context: TooltipItem<"pie">) {
            return `${context.label}: ${context.parsed.toFixed(1)}%`;
          },
        },
      },
    },
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0" style={{ maxHeight: "65%" }}>
        {loading ? (
          <div className="text-xs text-gray-500 text-center py-4">
            Calculating optimal portfolio allocation...
          </div>
        ) : allocations.length === 0 ? (
          <div className="text-xs text-gray-500 text-center py-4">
            No recommendations available
          </div>
        ) : (
          <div className="h-full flex flex-col">
            <div className="flex-shrink-0 pb-2">
              <div className="flex items-center justify-between mb-1.5">
                <div className="text-xs text-orange-500 font-semibold">
                  PORTFOLIO ALLOCATION
                </div>
                <select
                  value={riskLevel}
                  onChange={(e) =>
                    setRiskLevel(e.target.value as "low" | "medium" | "high")
                  }
                  className="bg-black text-white text-[10px] px-2 py-1 rounded border border-orange-700 focus:border-orange-500 focus:outline-none"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="flex items-center justify-center mb-1.5">
                <div style={{ height: "140px", width: "140px" }}>
                  <Pie data={pieData} options={pieOptions} />
                </div>
              </div>
              <div className="max-h-20 overflow-y-auto space-y-0.5">
                {allocations.map((item, index) => {
                  const stock = recommendations.find(
                    (r) => r.symbol === item.symbol,
                  );
                  return (
                    <div
                      key={item.symbol}
                      onClick={() => stock && onSelectStock?.(stock)}
                      className="flex items-center justify-between text-[10px] px-1.5 py-0.5 rounded hover:bg-gray-800/50 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-1.5">
                        <div
                          className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: colors[index] }}
                        />
                        <span className="text-gray-300 font-mono">
                          {item.symbol}
                        </span>
                      </div>
                      <span className="text-gray-400 font-mono">
                        {item.allocation.toFixed(1)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-orange-600 my-2"></div>

            <div className="flex-1 min-h-0 flex flex-col pb-2">
              <div className="text-xs text-orange-500 mb-1.5 font-semibold">
                SECTOR ALLOCATION
              </div>
              <div className="flex-1 overflow-y-auto space-y-1 min-h-0">
                {sectorAllocations.map((item) => (
                  <div key={item.sector} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-gray-300 font-mono">
                        {item.sector}
                      </span>
                      <span className="text-orange-500 font-mono font-semibold">
                        {item.allocation.toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full bg-gray-800 rounded-full h-1 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${item.allocation}%`,
                          backgroundColor:
                            sectorColors[
                              item.sector as keyof typeof sectorColors
                            ] || sectorColors.Other,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-orange-600"></div>
          </div>
        )}
      </div>

      <div className="flex-1 flex flex-col min-h-0">
        <div className="flex-1">
          <MetricCard
            title="Expected Return"
            value={`${metrics.expectedReturn.toFixed(2)}%`}
            tooltip="The average return you can expect from the portfolio based on recommended stocks."
            color="text-white"
            range=""
          />
        </div>

        <div className="border-t border-orange-600"></div>

        <div className="flex-1">
          <MetricCard
            title="Risk/Reward"
            value={averageRiskReward}
            tooltip="Average target-to-stop ratio across current recommendations."
            color="text-white"
            range=""
          />
        </div>

        <div className="border-t border-orange-600"></div>

        <div className="flex-1">
          <MetricCard
            title="Variance"
            value={metrics.variance.toFixed(2)}
            tooltip="Measures the volatility and risk of the portfolio - higher values indicate greater risk."
            color="text-white"
            range=""
          />
        </div>

        <div className="border-t border-orange-600"></div>

        <div className="flex-1">
          <MetricCard
            title="Sharpe Ratio"
            value={metrics.sharpeRatio.toFixed(2)}
            tooltip="Risk-adjusted return metric - higher values indicate better returns relative to risk taken."
            color="text-white"
            range=""
          />
        </div>

        <div className="border-t border-orange-600"></div>

        <div className="flex-1">
          <MetricCard
            title="Beta"
            value={metrics.beta.toFixed(2)}
            tooltip="Correlation with the market - values above 1 move more than market, below 1 move less."
            color="text-white"
            range=""
          />
        </div>
      </div>
    </div>
  );
}

interface MetricCardProps {
  title: string;
  value: string;
  tooltip: string;
  color: string;
  range: string;
}

function MetricCard({ title, value, tooltip, color, range }: MetricCardProps) {
  return (
    <div className="py-0.5 h-full flex flex-col justify-center">
      <div className="flex items-center justify-between mb-0.5">
        <div className="text-[10px] text-orange-500 uppercase font-semibold">
          {title}
        </div>
        <div className="group relative">
          <svg
            className="w-2.5 h-2.5 text-orange-500 cursor-help"
            fill="currentColor"
            viewBox="0 0 20 20"
          >
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
              clipRule="evenodd"
            />
          </svg>
          <div className="absolute right-0 top-6 w-48 bg-black text-white text-xs rounded p-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 border border-orange-600">
            {tooltip}
          </div>
        </div>
      </div>
      <div className="flex items-baseline gap-1.5">
        <RollingNumber
          value={value}
          className={`text-sm font-bold ${color} font-mono`}
        />
        {range && <div className="text-[9px] text-gray-500">{range}</div>}
      </div>
    </div>
  );
}
