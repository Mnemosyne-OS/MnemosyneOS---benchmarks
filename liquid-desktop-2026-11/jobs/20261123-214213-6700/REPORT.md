# NPU probe: 3 of 3 models answer right on the NPU (LFM2.5-1.2B-Instruct-int4-gq-ov, LFM3-1.7B-int4-cw-ov, LFM3-1.7B-int8-ov)

Canary: LFM2.5-350M-int8-ov (must stay OK before a setting is tried on the others).
OK = loads on the NPU and its greedy answer matches the CPU's (60 % or more of the start).

| setting | model | verdict | agreement | load s | error |
|---|---|---|---|---|---|
| default | LFM2.5-350M-int8-ov (canary) | OK | 1.0 | 3.4 |  |
| default | LFM3-1.7B-int8-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| default | LFM3-1.7B-int4-cw-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| default | LFM2.5-1.2B-Instruct-int4-gq-ov | OK | 0.59 | 29.5 |  |
| attn STATIC | LFM2.5-350M-int8-ov (canary) | OK | 1.0 | 3.6 |  |
| attn STATIC | LFM3-1.7B-int8-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| attn STATIC | LFM3-1.7B-int4-cw-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| attn STATIC | LFM2.5-1.2B-Instruct-int4-gq-ov | OK | 0.59 | 3.1 |  |
| attn PYRAMID | LFM2.5-350M-int8-ov (canary) | OK | 1.0 | 1.8 |  |
| attn PYRAMID | LFM3-1.7B-int8-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| attn PYRAMID | LFM3-1.7B-int4-cw-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| attn PYRAMID | LFM2.5-1.2B-Instruct-int4-gq-ov | OK | 0.59 | 8.0 |  |
| attn DYNAMIC | LFM2.5-350M-int8-ov (canary) | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| attn HFA | LFM2.5-350M-int8-ov (canary) | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\infer_request.cpp:246: |
| no V-opt | LFM2.5-350M-int8-ov (canary) | OK | 1.0 | 1.7 |  |
| no V-opt | LFM3-1.7B-int8-ov | OK | 1.0 | 10.5 |  |
| no V-opt | LFM3-1.7B-int4-cw-ov | OK | 1.0 | 33.5 |  |
| no V-opt | LFM2.5-1.2B-Instruct-int4-gq-ov | OK | 0.59 | 12.0 |  |
