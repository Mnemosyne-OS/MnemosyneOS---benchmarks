# Mnemosyne community bench

Measure the local model on your own machine, with a fictional dataset, and choose whether to share the result.

We only have numbers from one PC. Results from other cards, other RAM sizes and other models tell us which setups our local features can count on.

## Run it

You need Node.js 18 or newer and a model server running on your machine: Ollama, LM Studio, llama.cpp (`llama-server`), vLLM, Jan or KoboldCpp. Any server with an OpenAI-compatible `/v1/chat/completions` works.

```
node bench.mjs
```

A page opens in your browser. It lists the model servers it found on your machine and their models. You tick the benches you accept, follow the progress, see the whole result, then choose where it goes. Keep the terminal window open while you use the page. Nothing needs installing.

The page is served on `127.0.0.1` only, and its address carries a random key: another website open in your browser cannot drive it. `--no-browser` prints the address instead of opening it.

Prefer the terminal? `node bench.mjs --cli` asks the same questions there.

## The three benches

| Bench | What it measures | Time |
|---|---|---|
| Speed | Time to the first token, tokens per second, on a short and a long prompt (3 runs each) | 1 to 5 min |
| Notebook recall | 18 questions about a fictional notebook placed in the prompt (about 1,500 tokens, then about 9,500) | 3 to 30 min |
| Tool calling | 8 requests and 7 tools: does the model pick the right tool, with the right arguments? | 1 to 5 min |

Scoring is deterministic: no judge model, so anyone can re-check a result against the dataset.

For the long half of the recall bench, the server needs a context of at least 16,000 tokens. Ollama cuts longer prompts without an error by default; start it with `OLLAMA_CONTEXT_LENGTH=16384`. The runner warns you when it sees a prompt that was cut.

## What leaves your machine

1. The dataset, downloaded from this repository. Its sha256 is pinned in the runner: a different file is refused.
2. The requests to the model server address you give, usually `127.0.0.1`.
3. The result, only if you choose to share it. You see the full JSON first.

The result holds: your OS and its version, the CPU model, the number of threads, the RAM, the GPU name, the server and the model you used, and the scores. It never holds your hostname, your username, file paths or IP addresses.

At the end you choose one of three options:

- **Send to Mnemosyne**: a POST to `gate.mnemosyne-os.com`, no account needed.
- **Open a GitHub issue**: the result is prefilled in an issue that you submit from your own account. It is public.
- **Keep it here**: the JSON stays in `./community-bench-results/`.

## Without the questions

```
node bench.mjs --base-url http://127.0.0.1:11434/v1 --model qwen3:8b --quant Q4_K_M --gpu "RTX 3060 12 GB" --benches speed,tools --send file
```

`node bench.mjs --help` lists every option. A server that needs a key: `--api-key-env MY_KEY_VARIABLE`. The key is read from that variable and is never written to the result.

## The dataset

`dataset/v1/dataset.json`, built by `build-dataset.mjs`. Every name, place, company and number in it is fictional. Licence: CC0-1.0.

A change to the dataset makes a new version folder and a new pinned hash, so that results from different versions are never compared as if they were the same.

## Licence

The runner is MIT (`LICENSE-CODE` at the root of this repository). The dataset is CC0-1.0.

## Tests

```
node --test test/bench.test.mjs
```

They run the whole flow, in the terminal and through the page server, against a fake model server and a fake gate on `127.0.0.1`.
