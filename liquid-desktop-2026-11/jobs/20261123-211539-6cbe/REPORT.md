# NPU probe: 0 of 1 models answer right on the NPU

Canary: LFM2.5-350M-int8-ov (must stay OK before a setting is tried on the others).
OK = loads on the NPU and its greedy answer matches the CPU's (60 % or more of the start).

| setting | model | verdict | agreement | load s | error |
|---|---|---|---|---|---|
| default | LFM2.5-350M-int8-ov (canary) | OK | 1.0 | 2.0 |  |
| default | LFM3-1.7B-int8-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| attn STATIC | LFM2.5-350M-int8-ov (canary) | OK | 1.0 | 2.1 |  |
| attn STATIC | LFM3-1.7B-int8-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| attn PYRAMID | LFM2.5-350M-int8-ov (canary) | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| attn DYNAMIC | LFM2.5-350M-int8-ov (canary) | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| attn HFA | LFM2.5-350M-int8-ov (canary) | OK | 1.0 | 1.5 |  |
| attn HFA | LFM3-1.7B-int8-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
| no V-opt | LFM2.5-350M-int8-ov (canary) | OK | 1.0 | 1.9 |  |
| no V-opt | LFM3-1.7B-int8-ov | REFUSED |  |  | RuntimeError: Exception from src\inference\src\cpp\core.cpp:120: |
