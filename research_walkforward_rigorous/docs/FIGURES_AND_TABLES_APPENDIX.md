# Figures and Tables Appendix (Condensed)

**Document:** Figures and Tables Only  
**Period:** Q1 2026  
**Scope:** Inverted-scoring experiments and benchmark comparisons

---

## Figures

### Figure 1: Cumulative Returns
![Figure 1](../outputs/figure_academic_1_cumulative.png)

### Figure 2: Net Return vs Rebalancing Frequency
![Figure 2](../outputs/figure_academic_2_rebalancing.png)

### Figure 3: Drawdown Comparison
![Figure 3](../outputs/figure_academic_3_drawdown.png)

### Figure 4: Quartile Analysis (Inverse Correlation)
![Figure 4](../outputs/figure_academic_4_quartiles.png)

### Figure 5: Performance Comparison
![Figure 5](../outputs/figure_academic_5_performance_bars.png)

### Figure 6: Cumulative Performance (Detailed)
![Figure 6](../outputs/figure_academic_6_cumulative_detailed.png)

### Figure 7: Rebalancing Impact (Gross vs Net)
![Figure 7](../outputs/figure_academic_7_rebalancing_sidebyside.png)

### Figure 8: Risk-Return Profile
![Figure 8](../outputs/figure_academic_8_risk_return_scatter.png)

### Figure 9: Cost Impact vs Benchmarks (Rerun Verified)
![Figure 9](../outputs/figure_cost_impact_vs_benchmarks_rerun.png)

---

## Tables

### Table 1: Benchmark Returns (Q1 2026)

| Benchmark | Return |
|---|---:|
| Hang Seng Index (^HSI) | -5.89% |
| HSCE Index (^HSCE) | -8.67% |
| HSI ETF (2800.HK) | -5.50% |
| S&P 500 ETF (SPY) | -4.55% |

### Table 2: Strategy Performance Summary (Inverted Method)

| Configuration | Return | Sharpe |
|---|---:|---:|
| Gross (No Costs) | +0.67% | +2.67 |
| Net (Monthly) | -0.71% | -3.05 |
| Net (Quarterly, est.) | +0.21% | +1.82 |

### Table 3: Rebalancing Frequency Summary

| Frequency | Net Return |
|---|---:|
| Daily | -13.33% |
| Weekly | -2.33% |
| Biweekly | -0.83% |
| Monthly | -0.71% |
| Quarterly | +0.21% |
| Semi-Annual | +0.44% |
| Annual | +0.55% |

### Table 4: Quartile Diagnostic (Inverse Signal)

| Quartile | Avg Score | Avg Return | Win Rate |
|---|---:|---:|---:|
| Q1 (Lowest scores) | 0.0039 | +0.20% | 54.7% |
| Q2 | 0.0064 | +0.03% | 49.1% |
| Q3 | 0.0087 | -0.11% | 45.2% |
| Q4 (Highest scores) | 0.0123 | -0.29% | 35.8% |

### Table 5: Cost Impact Rerun (Same Scenario)

| Metric | With Costs | No Costs | Delta |
|---|---:|---:|---:|
| Total Return | -0.7084% | +0.6715% | +1.3799pp |
| Sharpe Ratio | -3.0452 | +2.6693 | +5.7145 |
| Win Rate | 33.33% | 66.67% | +33.33pp |

### Table 6: Inverse-Selected Top Stocks Variance (Top 10)

| Ticker | Appearances | Mean Realized Return | Std Realized Return | Win Rate | Cumulative Return |
|---|---:|---:|---:|---:|---:|
| 0175.HK | 7 | +1.8854% | 3.7512% | 57.1% | +13.51% |
| 0017.HK | 9 | +1.3890% | 2.8617% | 77.8% | +11.35% |
| 0019.HK | 8 | +1.2759% | 1.8626% | 87.5% | +10.55% |
| 2319.HK | 9 | +1.1819% | 2.4163% | 55.6% | +9.64% |
| 1299.HK | 12 | +0.5416% | 1.4413% | 58.3% | +6.58% |
| 0066.HK | 7 | +0.7720% | 1.0154% | 71.4% | +5.50% |
| 0384.HK | 14 | +0.2796% | 0.8743% | 42.9% | +3.93% |
| 0669.HK | 14 | +0.3131% | 2.0724% | 57.1% | +3.88% |
| 2388.HK | 13 | +0.2605% | 1.7181% | 61.5% | +3.26% |
| 0016.HK | 10 | +0.3304% | 1.9878% | 60.0% | +3.17% |

### Table 7: Tencent Exclusion Robustness Check

| Metric | With Tencent | Excluding Tencent | Delta |
|---|---:|---:|---:|
| Gross Return (monthly-act sample) | +0.6715% | +0.6632% | -0.0083pp |
| Tencent selected at act points | 1/3 | - | - |

---

**End of Appendix**  
**Figures:** 9  
**Tables:** 7