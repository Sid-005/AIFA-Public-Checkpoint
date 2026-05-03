#!/usr/bin/env python3
"""Fetch stock news from Yahoo Finance"""

import sys
import json
from datetime import datetime

try:
    import yfinance as yf
except ImportError:
    print(json.dumps({
        'error': 'yfinance library not installed. Run: pip3 install yfinance',
        'news': [],
        'symbol': sys.argv[1] if len(sys.argv) > 1 else ''
    }))
    sys.exit(1)


def transform_article(article):
    """
    Transform a yfinance news article to our standard format.
    
    Args:
        article: Raw article object from yfinance
        
    Returns:
        Transformed article dict or None if transformation fails
    """
    try:
                                                                              
        content = article.get('content') if article else None
        if not content:
            content = article
        
        if not content:
            return None
        
                                                       
        pub_date = content.get('pubDate', '')
        if pub_date:
            try:
                                       
                pub_timestamp = int(
                    datetime.fromisoformat(pub_date.replace('Z', '+00:00')).timestamp()
                )
            except (ValueError, AttributeError):
                pub_timestamp = int(datetime.now().timestamp())
        else:
            pub_timestamp = int(datetime.now().timestamp())
        
                                                          
        click_through = content.get('clickThroughUrl', {})
        canonical = content.get('canonicalUrl', {})
        link = (
            (click_through.get('url') if isinstance(click_through, dict) else click_through)
            or (canonical.get('url') if isinstance(canonical, dict) else canonical)
            or ''
        )
        
                                         
        provider = content.get('provider', {})
        publisher = provider.get('displayName', '') if isinstance(provider, dict) else ''
        
                                       
        transformed_article = {
            'uuid': article.get('id', content.get('id', '')),
            'title': content.get('title', ''),
            'publisher': publisher,
            'link': link,
            'providerPublishTime': pub_timestamp,
            'type': content.get('contentType', 'STORY'),
        }
        
                                    
        thumbnail = content.get('thumbnail', {})
        if thumbnail and isinstance(thumbnail, dict) and thumbnail.get('resolutions'):
            transformed_article['thumbnail'] = {
                'resolutions': thumbnail['resolutions']
            }
        
        return transformed_article
    
    except Exception as e:
        print(f"Error transforming article: {str(e)}", file=sys.stderr)
        return None


def get_stock_news(symbol, limit=10):
    """
    Fetch news for a given stock symbol using yfinance.
    
    Args:
        symbol: Stock ticker symbol (e.g., '0011.HK', 'AAPL')
        limit: Maximum number of news items to return (default: 10)
    
    Returns:
        List of transformed news articles
    """
    try:
                              
        ticker = yf.Ticker(symbol)
        
                  
        news = ticker.news
        
        if not news:
            return []
        
                                        
        news = news[:limit]
        
                                
        transformed_news = []
        for article in news:
            transformed = transform_article(article)
            if transformed:
                transformed_news.append(transformed)
        
        return transformed_news
    
    except Exception as e:
        print(f"Error fetching news for {symbol}: {str(e)}", file=sys.stderr)
        return []


def main():
    """Main entry point for the script."""
                                     
    if len(sys.argv) < 2:
        print(json.dumps({'error': 'No symbol provided', 'news': [], 'symbol': ''}))
        sys.exit(1)
    
    symbol = sys.argv[1]
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else 10
    
                
    news = get_stock_news(symbol, limit)
    
                    
    result = {
        'news': news,
        'symbol': symbol
    }
    print(json.dumps(result))


if __name__ == "__main__":
    main()
