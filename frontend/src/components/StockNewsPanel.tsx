"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { API_BASE_URL } from "../constants";

interface NewsItem {
  title: string;
  publisher: string;
  link: string;
  providerPublishTime: number;
  type: string;
  thumbnail?: {
    resolutions: Array<{ url: string }>;
  };
}

interface StockNewsPanelProps {
  symbol: string;
}

export default function StockNewsPanel({ symbol }: StockNewsPanelProps) {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchNews = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(
          `${API_BASE_URL}/api/stock-news/${symbol}`,
        );

        if (!response.ok) {
          throw new Error("Failed to fetch news");
        }

        const data = await response.json();
        setNews(data.news || []);
      } catch {
        setError("Unable to load news");
        setNews([]);
      } finally {
        setLoading(false);
      }
    };

    if (symbol) {
      fetchNews();
    }
  }, [symbol]);

  const formatTimeAgo = (timestamp: number) => {
    const now = Date.now();
    const diff = now - timestamp * 1000;
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (hours < 1) return "Just now";
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  return (
    <div className="trading-bg border-t trading-border flex flex-col h-full">
      <div className="p-3 border-b trading-border trading-bg-darker">
        <h3 className="text-sm font-semibold text-white">
          Latest News for {symbol}
        </h3>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-700 scrollbar-track-gray-900">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-gray-400 text-sm">Loading news...</div>
          </div>
        ) : error ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-red-400 text-sm">{error}</div>
          </div>
        ) : news.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-gray-400 text-sm">No news available</div>
          </div>
        ) : (
          <div className="divide-y trading-border">
            {news.map((item, index) => (
              <a
                key={index}
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="block p-3 hover:bg-gray-800/50 transition-colors"
              >
                <div className="flex gap-3">
                  {item.thumbnail?.resolutions?.[0]?.url && (
                    <Image
                      src={item.thumbnail.resolutions[0].url}
                      alt=""
                      className="w-20 h-14 object-cover rounded flex-shrink-0"
                      width={80}
                      height={56}
                      unoptimized
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm text-white font-medium mb-1 line-clamp-2">
                      {item.title}
                    </h4>
                    <div className="flex items-center gap-2 text-xs text-gray-400">
                      <span>{item.publisher}</span>
                      <span>•</span>
                      <span>{formatTimeAgo(item.providerPublishTime)}</span>
                    </div>
                  </div>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
