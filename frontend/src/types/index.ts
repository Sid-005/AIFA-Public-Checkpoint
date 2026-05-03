export interface StockRecommendation {
  symbol: string;
  pattern: string;
  recommendation: "Strong Buy" | "Buy" | "Accumulate";
  confidence: number;
  entryPrice: number; 
  currentPrice: number;
  targetPrice: number;
  stopLoss: number;
  timeframe: string;
  livePrice?: number;
  percentageChange?: number;
  change?: number; 
  timestamp: Date;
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
}

export interface PortfolioMetrics {
  expectedReturn: number;
  variance: number;
  sharpeRatio: number;
  beta: number;
}

export interface PortfolioAllocation {
  symbol: string;
  allocation: number;
}

export type SortColumn =
  | "ticker"
  | "pattern"
  | "confidence"
  | "entry"
  | "target"
  | "stop"
  | "time"
  | "timestamp"
  | "current"
  | null;
export type SortDirection = "asc" | "desc";
