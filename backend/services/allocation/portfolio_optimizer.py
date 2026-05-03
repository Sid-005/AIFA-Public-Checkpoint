"""Portfolio allocation using three distinct optimization methods based on risk profile"""

import sys
import json
from typing import List, Dict, Literal

class PortfolioAllocator:
    """Risk-profile-based portfolio allocator with three optimization methods."""

    def __init__(
        self,
        risk_free_rate: float = 0.03,
        inflation_rate: float = 0.02,
        risk_profile: Literal['low', 'medium', 'high'] = 'medium'
    ):
        self.risk_free_rate = risk_free_rate
        self.inflation_rate = inflation_rate
        self.real_risk_free_rate = risk_free_rate - inflation_rate
        self.risk_profile = risk_profile

    def calculate_stock_metrics(self, stock: Dict) -> Dict:
        current = stock['currentPrice']
        target = stock['targetPrice']
        stop_loss = stock['stopLoss']

        expected_return = (target - current) / current

        downside_risk = max((current - stop_loss) / current, 0.0001)

        real_expected_return = expected_return - self.inflation_rate

        risk_reward_ratio = real_expected_return / downside_risk if downside_risk > 0 else 0

        return {
            'symbol': stock['symbol'],
            'expectedReturn': real_expected_return,
            'downsideRisk': downside_risk,
            'riskRewardRatio': risk_reward_ratio
        }

    @staticmethod
    def _apply_weight_constraints(allocations: Dict[str, float], risk_profile: str) -> Dict[str, float]:
        if not allocations:
            return allocations

        max_weights = {
            'low': 15.0,
            'medium': 30.0,
            'high': 50.0       # Aggressive: allow high concentration in best picks
        }
        max_weight = max_weights.get(risk_profile, 30.0)

        adjusted = allocations.copy()
        iterations = 0

        while iterations < 10:
            iterations += 1
            capped = [sym for sym, w in adjusted.items() if w > max_weight]
            if not capped:
                break

            excess = 0.0
            for sym in capped:
                excess += adjusted[sym] - max_weight
                adjusted[sym] = max_weight

            recipients = [sym for sym, w in adjusted.items() if w < max_weight]
            if not recipients:
                break

            recipient_total = sum(adjusted[sym] for sym in recipients)
            if recipient_total <= 0:
                distribute = excess / len(recipients)
                for sym in recipients:
                    adjusted[sym] += distribute
            else:
                for sym in recipients:
                    share = adjusted[sym] / recipient_total
                    adjusted[sym] += excess * share

        return adjusted

    def score_by_method(self, metric: Dict, method: str) -> float:
        expected_return = metric['expectedReturn']
        downside_risk = metric['downsideRisk']
        risk_reward = metric['riskRewardRatio']

        if method == 'min_variance':
            base = 1.0 / max(downside_risk, 0.0001) # inverse of risk
            if expected_return <= 0:
                base *= 0.1  # Heavy penalty for negative return
            return max(base, 0.0)

        elif method == 'sharpe':
            return max(risk_reward, 0.0)

        else:
            return max(expected_return, 0.0)

    def allocate_portfolio(self, stocks: List[Dict]) -> Dict:
        if not stocks or len(stocks) == 0:
            return {
                'allocations': {},
                'total': 0.0,
                'metrics': {},
                'error': 'No stocks provided'
            }

        stock_metrics = [self.calculate_stock_metrics(stock) for stock in stocks]

        method_map = {
            'low': 'min_variance',
            'medium': 'sharpe',
            'high': 'max_return'
        }
        method = method_map[self.risk_profile]

        scored_metrics = []
        for metric in stock_metrics:
            score = self.score_by_method(metric, method)
            metric_with_score = {**metric, 'score': score}
            scored_metrics.append(metric_with_score)

        positive_scores = [m for m in scored_metrics if m['score'] > 0]

        if len(positive_scores) == 0:
            n = len(stocks)
            equal_weight = 100.0 / n
            return {
                'allocations': {m['symbol']: equal_weight for m in scored_metrics},
                'total': 100.0,
                'metrics': {
                    'expectedReturn': 0.0,
                    'portfolioRisk': 0.0,
                    'sharpeRatio': 0.0,
                    'model': f'{method}_{self.risk_profile}'
                },
                'stocks': scored_metrics
            }

        total_score = sum(m['score'] for m in positive_scores)

        allocations = {}
        for m in positive_scores:
            if total_score > 0:
                weight = (m['score'] / total_score) * 100
                allocations[m['symbol']] = round(weight, 2)

        allocations = self._apply_weight_constraints(allocations, self.risk_profile)

        if not allocations:
            n = len(stocks)
            equal_weight = 100.0 / n
            allocations = {m['symbol']: equal_weight for m in scored_metrics}

        total = sum(allocations.values())
        if total != 100.0 and allocations:
            max_symbol = max(allocations, key=allocations.get)
            allocations[max_symbol] = round(allocations[max_symbol] + (100.0 - total), 2)

        portfolio_return = sum(
            m['expectedReturn'] * (allocations.get(m['symbol'], 0) / 100)
            for m in stock_metrics
        )

        portfolio_risk = sum(
            m['downsideRisk'] * (allocations.get(m['symbol'], 0) / 100)
            for m in stock_metrics
        )

        sharpe_ratio = (
            (portfolio_return - self.real_risk_free_rate) / portfolio_risk
            if portfolio_risk > 0 else 0
        )

        return {
            'allocations': allocations,
            'total': round(sum(allocations.values()), 2),
            'metrics': {
                'expectedReturn': round(portfolio_return, 4),
                'portfolioRisk': round(portfolio_risk, 4),
                'sharpeRatio': round(sharpe_ratio, 4),
                'riskProfile': self.risk_profile,
                'method': method,
                'realRiskFreeRate': round(self.real_risk_free_rate, 4),
                'model': 'risk_profile_based'
            },
            'stocks': scored_metrics
        }

def main():
    """Main entry point for the script."""
    if len(sys.argv) < 2:
        print(json.dumps({
            'error': 'No stocks provided',
            'usage': 'python3 portfolio_optimizer.py <stocks_json> [risk_profile] [risk_free_rate] [inflation_rate]'
        }))
        sys.exit(1)

    try:
        stocks = json.loads(sys.argv[1])

        if not isinstance(stocks, list) or len(stocks) == 0:
            print(json.dumps({
                'error': 'Stocks must be a non-empty JSON array'
            }))
            sys.exit(1)

        required_fields = ['symbol', 'currentPrice', 'entryPrice', 'targetPrice', 'stopLoss']
        for stock in stocks:
            for field in required_fields:
                if field not in stock:
                    print(json.dumps({
                        'error': f'Missing required field: {field}',
                        'stock': stock
                    }))
                    sys.exit(1)

        risk_profile = sys.argv[2] if len(sys.argv) > 2 else 'medium'
        if risk_profile not in ('low', 'medium', 'high'):
            risk_profile = 'medium'

        risk_free_rate = float(sys.argv[3]) if len(sys.argv) > 3 else 0.03
        inflation_rate = float(sys.argv[4]) if len(sys.argv) > 4 else 0.02

        allocator = PortfolioAllocator(
            risk_free_rate=risk_free_rate,
            inflation_rate=inflation_rate,
            risk_profile=risk_profile
        )
        result = allocator.allocate_portfolio(stocks)

        print(json.dumps(result, indent=2))

    except json.JSONDecodeError as e:
        print(json.dumps({
            'error': 'Invalid JSON format for stocks',
            'details': str(e)
        }))
        sys.exit(1)
    except ValueError as e:
        print(json.dumps({
            'error': 'Invalid parameter format',
            'details': str(e)
        }))
        sys.exit(1)
    except Exception as e:
        print(json.dumps({
            'error': f'Unexpected error: {str(e)}',
            'type': type(e).__name__
        }))
        sys.exit(1)

if __name__ == "__main__":
    main()
