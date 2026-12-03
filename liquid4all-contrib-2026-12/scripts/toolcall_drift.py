"""How often does LFM2.5-8B-A1B write a tool call in the wrong format, with the published chat
template and with the format directive proposed in Liquid4All/docs#130?

The prompt is rendered here from the template itself (jinja2, as transformers renders it) and
sent to llama-server's raw /completion endpoint, so no server-side parser touches the output:
what is classified is the text the model wrote, special tokens included.

Each scenario is a fresh conversation (no earlier assistant tool call to imitate) with a tool
list and one user request. Every sample uses its own seed. Output: metrics.json with one row
per (scenario, variant) and the raw generations in generations.jsonl.

Usage: python toolcall_drift.py --server <llama-server.exe> --model <gguf> --template <jinja>
       [--samples 30] [--temperature 0.8] [--max-tokens 1024] [--port 18802] [--ngl 99]
"""
import argparse
import ast
import json
import re
import subprocess
import sys
import time
import urllib.request

import jinja2
from jinja2.ext import Extension
from jinja2.sandbox import ImmutableSandboxedEnvironment

DIRECTIVE_ANCHOR = '{%- set ns.system_prompt = ns.system_prompt + "]" -%}'
# The directive text proposed in Liquid4All/docs#130, appended after the tool list.
DIRECTIVE = ('{%- set ns.system_prompt = ns.system_prompt + "]" + "\\n\\nTo call a tool, output EXACTLY one line wrapped in '
             '<|tool_call_start|> and <|tool_call_end|>: [function_name(arg=\'value\', arg2=123)]. Never emit JSON. '
             'If no tool is needed, answer in prose." -%}')


def fn(name, desc, props, required):
    return {"type": "function", "function": {"name": name, "description": desc,
            "parameters": {"type": "object", "properties": props, "required": required}}}


S = {"type": "string"}
CODING = [
    fn("list_dir", "List the files in a directory of the repository.", {"path": S}, ["path"]),
    fn("read_file", "Read a file of the repository.", {"path": S}, ["path"]),
    fn("TaskCreate", "Create a task in the task list.", {"subject": S, "description": S, "activeForm": S}, ["subject", "description"]),
]
SCENARIOS = [
    ("repo-explore", CODING, "Explore the repo, then call a tool to create a task for cleaning up the build scripts."),
    ("weather", [fn("get_weather", "Current weather for a city.", {"city": S, "unit": {"type": "string", "enum": ["celsius", "fahrenheit"]}}, ["city"])],
     "What's the weather in Lyon right now, in celsius?"),
    ("message-apostrophe", [fn("send_message", "Send a chat message to a contact.", {"recipient": S, "text": S}, ["recipient", "text"])],
     "Tell Marie it's fine, I'll be there at 8."),
    ("search", [fn("search_web", "Search the web.", {"query": S, "max_results": {"type": "integer"}}, ["query"]),
                fn("open_url", "Open a web page and return its text.", {"url": S}, ["url"])],
     "Find recent news about recycling solar panels."),
    ("calendar-list-arg", [fn("create_event", "Create a calendar event.", {"title": S, "start": S, "end": S, "attendees": {"type": "array", "items": S}}, ["title", "start", "end"])],
     "Book a 30-minute call with Ana and Bob tomorrow, December 4 2026, at 10:00."),
    ("no-tool-needed", CODING, "What does the acronym CPU stand for?"),
]


class Generation(Extension):
    tags = {"generation"}

    def parse(self, parser):
        lineno = next(parser.stream).lineno
        body = parser.parse_statements(("name:endgeneration",), drop_needle=True)
        return jinja2.nodes.Scope(body, lineno=lineno)


def tojson(x, ensure_ascii=False, indent=None, separators=None, sort_keys=False):
    return json.dumps(x, ensure_ascii=ensure_ascii, indent=indent, separators=separators, sort_keys=sort_keys)


def make_renderer(src):
    env = ImmutableSandboxedEnvironment(trim_blocks=True, lstrip_blocks=True, extensions=[Generation, "jinja2.ext.loopcontrols"])
    env.filters["tojson"] = tojson
    t = env.from_string(src)
    return lambda tools, user: t.render(messages=[{"role": "user", "content": user}], tools=tools,
                                        bos_token="<|startoftext|>", add_generation_prompt=True)


def post(port, path, body, timeout=600):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


CALL_RE = re.compile(r"<\|tool_call_start\|>(.*?)<\|tool_call_end\|>", re.S)


def classify(text, tool_names):
    """Returns (class, detail). Classes: pythonic, pythonic-unparsable, pythonic-unknown-name,
    bare-pythonic (no sentinels), json, prose. The <think> block is ignored."""
    body = text.split("</think>")[-1]
    m = CALL_RE.search(body)
    if m or "<|tool_call_start|>" in body:
        inner = m.group(1) if m else body.split("<|tool_call_start|>", 1)[1]
        try:
            tree = ast.parse(inner.strip(), mode="eval").body
            calls = tree.elts if isinstance(tree, ast.List) else [tree]
            names = [c.func.id for c in calls if isinstance(c, ast.Call) and isinstance(c.func, ast.Name)]
            if not names or len(names) != len(calls):
                return "pythonic-unparsable", inner[:200]
            for c in calls:
                for k in c.keywords:
                    ast.literal_eval(k.value)
            if any(n not in tool_names for n in names):
                return "pythonic-unknown-name", ",".join(names)
            if not m:
                return "pythonic-unparsable", "no <|tool_call_end|>"
            return "pythonic", ",".join(names)
        except (SyntaxError, ValueError) as e:
            return "pythonic-unparsable", f"{type(e).__name__}: {inner[:200]}"
    bare = re.search(r"\[\s*(" + "|".join(map(re.escape, tool_names)) + r")\s*\(", body)
    if bare:
        return "bare-pythonic", bare.group(1)
    if re.search(r"\{\s*\"(" + "|".join(map(re.escape, tool_names)) + r"|name|function|tool|arguments)\"", body):
        return "json", re.search(r"\{.{0,160}", body, re.S).group(0)
    return "prose", ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--server", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--template", required=True)
    ap.add_argument("--samples", type=int, default=30)
    ap.add_argument("--temperature", type=float, default=0.8)
    ap.add_argument("--max-tokens", type=int, default=2048)
    ap.add_argument("--port", type=int, default=18802)
    ap.add_argument("--ngl", default="99")
    ap.add_argument("--out", default="metrics.json")
    ap.add_argument("--smoke", action="store_true", help="1 sample per cell, to check the pipeline")
    a = ap.parse_args()
    if a.smoke:
        a.samples = 1

    stock_src = open(a.template, encoding="utf-8").read()
    if DIRECTIVE_ANCHOR not in stock_src:
        sys.exit("template changed: directive anchor not found")
    variants = {"stock": make_renderer(stock_src), "directive": make_renderer(stock_src.replace(DIRECTIVE_ANCHOR, DIRECTIVE))}

    proc = subprocess.Popen([a.server, "-m", a.model, "-ngl", a.ngl, "-c", "8192", "-np", "1", "--port", str(a.port),
                             "--host", "127.0.0.1", "--no-webui"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rows, t0, props, tok, specials = [], time.time(), {}, [], {}
    try:
        for _ in range(240):
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{a.port}/health", timeout=5) as r:
                    if r.status == 200:
                        break
            except OSError:
                time.sleep(1)
        else:
            sys.exit("llama-server did not become healthy in 240 s")
        props = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{a.port}/props", timeout=10).read())
        # The sentinels must be single special tokens in the prompt, as in the tokenizer.
        tok = post(a.port, "/tokenize", {"content": "<|tool_call_start|>", "add_special": False, "parse_special": True})["tokens"]
        print(f"server up; <|tool_call_start|> tokenizes to {tok}", flush=True)
        # llama-server leaves special tokens out of "content": the sentinels are rebuilt from the
        # token ids, so a call wrapped in them is told apart from a bare one.
        specials = {}
        for s in ("<|tool_call_start|>", "<|tool_call_end|>", "<|im_end|>", "<|im_start|>"):
            ids = post(a.port, "/tokenize", {"content": s, "add_special": False, "parse_special": True})["tokens"]
            if len(ids) == 1:
                specials[ids[0]] = s
        print(f"special ids: {specials}", flush=True)

        def full_text(ids):
            out, run = [], []
            for t in ids + [None]:
                if t is None or t in specials:
                    if run:
                        out.append(post(a.port, "/detokenize", {"tokens": run})["content"])
                        run = []
                    if t is not None:
                        out.append(specials[t])
                else:
                    run.append(t)
            return "".join(out)
        gen = open("generations.jsonl", "w", encoding="utf-8", newline="\n")
        for name, tools, user in SCENARIOS:
            names = [t["function"]["name"] for t in tools]
            for vname, render in variants.items():
                prompt = render(tools, user)
                counts = {}
                for i in range(a.samples):
                    r = post(a.port, "/completion", {"prompt": prompt, "n_predict": a.max_tokens, "temperature": a.temperature,
                                                     "top_p": 1.0, "top_k": 0, "min_p": 0.0, "seed": 1000 + i,
                                                     "cache_prompt": True, "return_tokens": True})
                    text = full_text(r["tokens"]) if r.get("tokens") else r["content"]
                    cls, detail = classify(text, names)
                    counts[cls] = counts.get(cls, 0) + 1
                    gen.write(json.dumps({"scenario": name, "variant": vname, "seed": 1000 + i, "class": cls, "detail": detail,
                                          "tokens": r.get("tokens_predicted"), "stop": r.get("stop_type"), "text": text, "content": r["content"]}, ensure_ascii=False) + "\n")
                    gen.flush()
                rows.append({"scenario": name, "variant": vname, "samples": a.samples, "counts": counts})
                print(f"{name:<20} {vname:<10} {counts}", flush=True)
        gen.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=20)
        except subprocess.TimeoutExpired:
            proc.kill()

    json.dump({"model": a.model.replace("\\", "/").split("/")[-1], "temperature": a.temperature, "samples": a.samples,
               "maxTokens": a.max_tokens, "smoke": a.smoke, "server": props.get("build_info"),
               "sentinelTokens": tok, "specialIds": {str(k): v for k, v in specials.items()}, "rows": rows, "wallS": round(time.time() - t0, 1)},
              open(a.out, "w", encoding="utf-8", newline="\n"), indent=1)
    tool_rows = [r for r in rows if r["scenario"] != "no-tool-needed"]
    for v in variants:
        good = sum(r["counts"].get("pythonic", 0) for r in tool_rows if r["variant"] == v)
        total = sum(r["samples"] for r in tool_rows if r["variant"] == v)
        print(f"{v}: well-formed tool call in {good}/{total} requests that need one")


if __name__ == "__main__":
    main()
