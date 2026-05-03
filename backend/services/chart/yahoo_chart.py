#!/usr/bin/env python3
"""Fetch historical chart data from Yahoo Finance"""

import sys
import json
import math
from datetime import datetime

try:
    import yfinance as yf
except ImportError:
    print(json.dumps({
        'error': 'yfinance library not installed. Run: pip3 install yfinance'
    }))
    sys.exit(1)


def get_chart_data(symbol, start_timestamp, end_timestamp, interval='1d'):
    """
    Fetch historical chart data for a given symbol.
    
    Args:
        symbol: Stock ticker symbol
        start_timestamp: Start time (Unix timestamp in seconds)
        end_timestamp: End time (Unix timestamp in seconds)
        interval: Data interval (1m, 5m, 15m, 30m, 1h, 1d, etc.)
    
    Returns:
        Dictionary in Yahoo Finance chart API format
    """
    try:
                              
        ticker = yf.Ticker(symbol)
        
                                        
        start_date = datetime.fromtimestamp(int(start_timestamp))
        end_date = datetime.fromtimestamp(int(end_timestamp))
        
                               
        hist = ticker.history(start=start_date, end=end_date, interval=interval)
        
        if hist.empty:
            return None
        
                                       
        info = ticker.info
        
                                
        timestamps = [int(ts.timestamp()) for ts in hist.index]
        
                                  
        quote = {
            'open': [_safe_number(v) for v in hist['Open'].tolist()],
            'high': [_safe_number(v) for v in hist['High'].tolist()],
            'low': [_safe_number(v) for v in hist['Low'].tolist()],
            'close': [_safe_number(v) for v in hist['Close'].tolist()],
            'volume': [_safe_int(v) for v in hist['Volume'].tolist()]
        }
        
                                                             
        close_last = _safe_number(hist['Close'].iloc[-1]) if not hist.empty else None
        close_first = _safe_number(hist['Close'].iloc[0]) if not hist.empty else None
        close_prev = _safe_number(hist['Close'].iloc[-2]) if len(hist) > 1 else close_first

        meta = {
            'currency': info.get('currency', 'HKD'),
            'symbol': symbol,
            'exchangeName': info.get('exchange', 'HKG'),
            'instrumentType': info.get('quoteType', 'EQUITY'),
            'firstTradeDate': timestamps[0] if timestamps else None,
            'regularMarketTime': timestamps[-1] if timestamps else None,
            'gmtoffset': 28800,                
            'timezone': 'HKT',
            'exchangeTimezoneName': 'Asia/Hong_Kong',
            'regularMarketPrice': close_last,
            'chartPreviousClose': close_first,
            'previousClose': close_prev,
            'scale': 3,
            'priceHint': 2,
            'currentTradingPeriod': {
                'pre': {'timezone': 'HKT', 'start': timestamps[0] if timestamps else None, 'end': timestamps[-1] if timestamps else None, 'gmtoffset': 28800},
                'regular': {'timezone': 'HKT', 'start': timestamps[0] if timestamps else None, 'end': timestamps[-1] if timestamps else None, 'gmtoffset': 28800},
                'post': {'timezone': 'HKT', 'start': timestamps[0] if timestamps else None, 'end': timestamps[-1] if timestamps else None, 'gmtoffset': 28800}
            },
            'dataGranularity': interval,
            'range': '',
            'validRanges': ['1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'ytd', 'max']
        }
        
                                                    
        chart_data = {
            'chart': {
                'result': [{
                    'meta': meta,
                    'timestamp': timestamps,
                    'indicators': {
                        'quote': [quote]
                    }
                }],
                'error': None
            }
        }
        
        return chart_data
    
    except Exception as e:
        print(f"Error fetching chart data for {symbol}: {str(e)}", file=sys.stderr)
        return None


def main():
    """Main entry point for the script."""
                                     
    if len(sys.argv) < 4:
        print(json.dumps({
            'error': 'Missing required arguments: symbol, period1, period2',
            'usage': 'python3 yahoo_chart.py <symbol> <period1> <period2> [interval]'
        }))
        sys.exit(1)
    
    symbol = sys.argv[1]
    period1 = sys.argv[2]
    period2 = sys.argv[3]
    interval = sys.argv[4] if len(sys.argv) > 4 else '1d'
    
                      
    chart_data = get_chart_data(symbol, period1, period2, interval)
    
    if chart_data:
        # strict JSON output; never emit NaN / Infinity tokens
        print(json.dumps(chart_data, allow_nan=False))
    else:
                                                  
        error_response = {
            'chart': {
                'result': None,
                'error': {
                    'code': 'Not Found',
                    'description': f'No data found for symbol {symbol}'
                }
            }
        }
        print(json.dumps(error_response, allow_nan=False))
        sys.exit(1)


def _safe_number(value, fallback=None):
    """Convert to finite float, otherwise fallback."""
    try:
        x = float(value)
        if math.isfinite(x):
            return x
    except Exception:
        pass
    return fallback


def _safe_int(value, fallback=0):
    """Convert to non-negative int, handling NaN/None safely."""
    x = _safe_number(value, None)
    if x is None:
        return fallback
    try:
        return max(int(x), 0)
    except Exception:
        return fallback


if __name__ == "__main__":
    main()
