# Benchmark results

1,000 questions, ground truth computed independently in Python (`bench/generate.py`). Higher is better.

| Solver | Overall | units | money | dates | finance | Coverage |
|---|---|---|---|---|---|---|
| Exact MCP (engines) | **100.0%** (1000/1000) | 100.0% (200/200) | 100.0% (250/250) | 100.0% (250/250) | 100.0% (300/300) | 1000/1000 |
| Naive float one-liners | **92.8%** (542/584) | n/a | 88.8% (222/250) | 85.7% (72/84) | 99.2% (248/250) | 584/1000 |

Naive float one-liners only exist for money, finance and two date operations, so coverage is partial; the percentages are over the questions they can attempt.
