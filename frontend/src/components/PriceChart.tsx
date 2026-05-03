"use client";

import { useEffect, useRef, useState } from "react";
import {
  createChart,
  ColorType,
  IChartApi,
  ISeriesApi,
  UTCTimestamp,
} from "lightweight-charts";
import { API_BASE_URL } from "../constants";

interface PriceChartProps {
  symbol: string;
  isExpanded?: boolean;
}

type CandleData = {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
};

type VolumeData = {
  time: UTCTimestamp;
  value: number;
  color: string;
};

type ChartQuote = {
  open: Array<number | null>;
  high: Array<number | null>;
  low: Array<number | null>;
  close: Array<number | null>;
  volume: Array<number | null>;
};

type ChartResult = {
  timestamp: number[];
  indicators: { quote: [ChartQuote] };
};

export default function PriceChart({
  symbol,
  isExpanded = false,
}: PriceChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    let isMounted = true;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "#000000" },
        textColor: "#ff6600",
      },
      grid: {
        vertLines: { color: "#1a1a1a" },
        horzLines: { color: "#1a1a1a" },
      },
      width: chartContainerRef.current.clientWidth,
      height: chartContainerRef.current.clientHeight,
      rightPriceScale: { borderColor: "#ff6600" },
      timeScale: {
        borderColor: "#ff6600",
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: { mode: 1 },
    });

    chartRef.current = chart;

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#00ff00",
      downColor: "#ff0000",
      borderUpColor: "#00ff00",
      borderDownColor: "#ff0000",
      wickUpColor: "#00ff00",
      wickDownColor: "#ff0000",
    });
    candleSeriesRef.current = candleSeries;

    const volumeSeries = chart.addHistogramSeries({
      color: "#ff6600",
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volumeSeriesRef.current = volumeSeries;

    chart.priceScale("").applyOptions({
      scaleMargins: { top: 0.7, bottom: 0 },
    });

    const fetchChartData = async () => {
      if (!isMounted) return;

      try {
        setLoading(true);
        setError(null);

        const period2 = Math.floor(Date.now() / 1000);
        const period1 = period2 - 20 * 365 * 24 * 60 * 60;

        const response = await fetch(
          `${API_BASE_URL}/api/chart/${symbol}?period1=${period1}&period2=${period2}&interval=1d`,
        );

        if (!isMounted) return;
        if (!response.ok) throw new Error("Failed to fetch chart data");

        const data = await response.json();
        if (!isMounted) return;

        const result = data?.chart?.result?.[0] as ChartResult | undefined;
        if (!result) {
          throw new Error("No chart data returned");
        }
        const timestamps = result.timestamp;
        const quote = result.indicators.quote[0];

        const candleData = timestamps
          .map((timestamp: number, index: number): CandleData | null => {
            const open = quote.open[index];
            const high = quote.high[index];
            const low = quote.low[index];
            const close = quote.close[index];

            if (
              open === null ||
              high === null ||
              low === null ||
              close === null
            ) {
              return null;
            }

            return { time: timestamp as UTCTimestamp, open, high, low, close };
          })
          .filter(
            (item: CandleData | null): item is CandleData => item !== null,
          );

        const volumeData = timestamps
          .map((timestamp: number, index: number): VolumeData | null => {
            const volume = quote.volume[index];
            const close = quote.close[index];
            const open = quote.open[index];

            if (volume === null || close === null || open === null) {
              return null;
            }

            return {
              time: timestamp as UTCTimestamp,
              value: volume,
              color: close >= open ? "#00ff0080" : "#ff000080",
            };
          })
          .filter(
            (item: VolumeData | null): item is VolumeData => item !== null,
          );

        if (!isMounted) return;

        if (candleSeriesRef.current && candleData.length > 0) {
          candleSeriesRef.current.setData(candleData);
        }

        if (volumeSeriesRef.current && volumeData.length > 0) {
          volumeSeriesRef.current.setData(volumeData);
        }

        if (chartRef.current) {
          chartRef.current.timeScale().fitContent();
        }

        if (isMounted) {
          setLoading(false);
        }
      } catch {
        if (isMounted) {
          setError("Failed to load chart data");
          setLoading(false);
        }
      }
    };

    fetchChartData();

    const handleResize = () => {
      if (isMounted && chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight,
        });
      }
    };

    resizeObserverRef.current = new ResizeObserver(handleResize);
    if (chartContainerRef.current) {
      resizeObserverRef.current.observe(chartContainerRef.current);
    }

    window.addEventListener("resize", handleResize);

    return () => {
      isMounted = false;

      window.removeEventListener("resize", handleResize);

      if (resizeObserverRef.current) {
        resizeObserverRef.current.disconnect();
        resizeObserverRef.current = null;
      }

      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }

      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [symbol, isExpanded]);

  return (
    <div className="w-full h-full relative">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#000000]">
          <div className="text-orange-500">Loading chart data...</div>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#000000]">
          <div className="text-red-500">{error}</div>
        </div>
      )}
      <div ref={chartContainerRef} className="w-full h-full" />
    </div>
  );
}
