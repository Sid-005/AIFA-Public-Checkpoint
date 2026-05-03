#!/usr/bin/env python3
"""Fetch stock data from Yahoo Finance"""

import sys
import json
import math

try:
    import yfinance as yf
except ImportError:
    print(json.dumps({
        'error': 'yfinance library not installed. Run: pip3 install yfinance',
        'symbol': sys.argv[1] if len(sys.argv) > 1 else ''
    }))
    sys.exit(1)


def get_stock_data(symbol):
    """
    Fetch current stock data for a given symbol.
    
    Args:
        symbol: Stock ticker symbol (e.g., '0011.HK', 'AAPL')
    
    Returns:
        Dictionary with stock data or None if fetch fails
    """
    try:
                              
        ticker = yf.Ticker(symbol)
        
                          
        info = ticker.info
        
                                                                     
        hist = ticker.history(period='2d')
        
        if hist.empty:
            return None
        
                                  
        latest = hist.iloc[-1]
        
                                                                                  
        if len(hist) > 1:
            previous_close = hist.iloc[-2]['Close']
        else:
            previous_close = info.get('previousClose', latest['Close'])
        
                                                                                  
        current_price = info.get('currentPrice') or info.get('regularMarketPrice') or latest['Close']
        
                                             
        change = current_price - previous_close
        change_percent = (change / previous_close * 100) if previous_close > 0 else 0
        
                        
        stock_data = {
            'symbol': symbol,
            'price': float(current_price),
            'change': float(change),
            'changePercent': float(change_percent),
            'dayHigh': float(latest['High']),
            'dayLow': float(latest['Low']),
            'open': float(latest['Open']),
            'previousClose': float(previous_close),
            'volume': int(latest['Volume'])
        }
        return _sanitize_stock_data(stock_data)
    
    except Exception as e:
        print(f"Error fetching stock data for {symbol}: {str(e)}", file=sys.stderr)
        return None


def main():
    """Main entry point for the script."""
                                     
    if len(sys.argv) < 2:
        print(json.dumps({'error': 'No symbol provided'}))
        sys.exit(1)
    
    symbol = sys.argv[1]
    
                      
    stock_data = get_stock_data(symbol)
    
    if stock_data:
        # strict JSON: do not allow NaN / Infinity tokens
        print(json.dumps(stock_data, allow_nan=False))
    else:
        print(json.dumps({
            'error': f'Failed to fetch stock data for {symbol}',
            'symbol': symbol
        }))
        sys.exit(1)


def _sanitize_number(value, fallback=0.0):
    """Ensure numeric fields are finite JSON-safe numbers."""
    try:
        x = float(value)
        if math.isfinite(x):
            return x
    except Exception:
        pass
    return float(fallback)


def _sanitize_stock_data(data):
    """
    Replace NaN/inf with sensible fallbacks so JSON parsing never fails in Node.
    """
    price = _sanitize_number(data.get("price"), 0.0)
    previous_close = _sanitize_number(data.get("previousClose"), price)
    day_high = _sanitize_number(data.get("dayHigh"), price)
    day_low = _sanitize_number(data.get("dayLow"), price)
    day_open = _sanitize_number(data.get("open"), previous_close)
    volume_raw = data.get("volume", 0)
    try:
        volume = int(volume_raw) if volume_raw is not None else 0
    except Exception:
        volume = 0

    clean = {
        "symbol": data.get("symbol", ""),
        "price": price,
        "change": _sanitize_number(data.get("change"), price - previous_close),
        "changePercent": _sanitize_number(
            data.get("changePercent"),
            ((price - previous_close) / previous_close * 100) if previous_close > 0 else 0.0,
        ),
        "dayHigh": day_high,
        "dayLow": day_low,
        "open": day_open,
        "previousClose": previous_close,
        "volume": max(volume, 0),
    }
    return clean


if __name__ == "__main__":
    main()
