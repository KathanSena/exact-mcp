# Benchmark results

1,000 questions, ground truth computed independently in Python (`bench/generate.py`). Higher is better.

| Solver | Overall | units | money | dates | finance | Coverage |
|---|---|---|---|---|---|---|
| Exact MCP (engines) | **100.0%** (1000/1000) | 100.0% (200/200) | 100.0% (250/250) | 100.0% (250/250) | 100.0% (300/300) | 1000/1000 |
| Naive float one-liners | **93.0%** (543/584) | n/a | 88.8% (222/250) | 84.5% (71/84) | 100.0% (250/250) | 584/1000 |

Naive float one-liners only exist for money, finance and two date operations, so coverage is partial; the percentages are over the questions they can attempt.
