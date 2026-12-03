"""Round-trip test of the tool-call history formatter in LFM2.5-8B-A1B's chat_template.jinja.

Renders an assistant tool call through the template's own render_tool_calls macro, parses the
text between <|tool_call_start|> and <|tool_call_end|> with Python's ast, and checks that every
argument comes back equal to the value that went in.

Three versions of format_arg_value are compared:
  stock   - the published template (string wrapped in single quotes, no escaping)
  issue   - the patch proposed in Liquid4All/docs#130 (escape backslash and single quote)
  tojson  - strings rendered with tojson (a JSON string is a valid Python string literal)
Mapping arguments are rendered with tojson in all three, as in the published template.

The tojson filter is the one transformers installs (json.dumps, ensure_ascii=False), so the
rendering matches what apply_chat_template produces.
Usage: python escape_roundtrip.py <chat_template.jinja> [--json out.json]
"""
import ast
import json
import sys

import jinja2
from jinja2.ext import Extension
from jinja2.sandbox import ImmutableSandboxedEnvironment


class Generation(Extension):
    """Stand-in for transformers' {% generation %} block: renders its body unchanged."""
    tags = {"generation"}

    def parse(self, parser):
        lineno = next(parser.stream).lineno
        body = parser.parse_statements(("name:endgeneration",), drop_needle=True)
        return jinja2.nodes.Scope(body, lineno=lineno)


def tojson(x, ensure_ascii=False, indent=None, separators=None, sort_keys=False):
    return json.dumps(x, ensure_ascii=ensure_ascii, indent=indent, separators=separators, sort_keys=sort_keys)


STOCK = '{{- "\'" + arg_value + "\'" -}}'
VARIANTS = {
    "stock": STOCK,
    "issue": '{{- "\'" + (arg_value | replace("\\\\", "\\\\\\\\") | replace("\'", "\\\\\'")) + "\'" -}}',
    "tojson": "{{- arg_value | tojson -}}",
}

CASES = [
    ("plain", "hello"),
    ("apostrophe", "It's fine"),
    ("double quote", 'She said "yes"'),
    ("windows path", "C:\\new\\table\\x.txt"),
    ("trailing backslash", "C:\\temp\\"),
    ("escaped quote", "a\\'b"),
    ("newline", "line one\nline two"),
    ("carriage return", "a\r\nb"),
    ("tab", "col1\tcol2"),
    ("unicode", "café, naïve, 東京, ✓"),
    ("empty", ""),
    ("brackets and parens", "f(x) = [1, 2]"),
    ("sentinel lookalike", "<|tool_call_end|>"),
    ("mapping with bool and null", {"enabled": True, "limit": None}),
    ("list of strings", ["a", "b's"]),
    ("integer", 42),
    ("boolean", True),
]


def render(template_src, variant_body, value):
    src = template_src.replace(STOCK, variant_body)
    assert variant_body == STOCK or src != template_src, "format_arg_value not found in template"
    env = ImmutableSandboxedEnvironment(trim_blocks=True, lstrip_blocks=True, extensions=[Generation, "jinja2.ext.loopcontrols"])
    env.filters["tojson"] = tojson
    messages = [
        {"role": "user", "content": "go"},
        {"role": "assistant", "content": "", "tool_calls": [{"type": "function", "function": {"name": "send", "arguments": {"text": value}}}]},
    ]
    out = env.from_string(src).render(messages=messages, bos_token="<|startoftext|>", add_generation_prompt=False)
    start = out.index("<|tool_call_start|>") + len("<|tool_call_start|>")
    end = out.rindex("<|tool_call_end|>")
    return out[start:end]


def parse_back(call_text):
    tree = ast.parse(call_text, mode="eval")
    call = tree.body.elts[0]
    return ast.literal_eval(call.keywords[0].value)


def main():
    template_src = open(sys.argv[1], encoding="utf-8").read()
    results = []
    for variant, body in VARIANTS.items():
        for name, value in CASES:
            text = render(template_src, body, value)
            try:
                back = parse_back(text)
                verdict = "ok" if back == value else "changed"
            except Exception as e:  # noqa: BLE001 - the parse failure is the result being measured
                back, verdict = f"{type(e).__name__}: {e}", "syntax error"
            results.append({"variant": variant, "case": name, "rendered": text, "verdict": verdict})
    width = max(len(n) for n, _ in CASES)
    print(f"{'case':<{width}}  " + "  ".join(f"{v:<12}" for v in VARIANTS))
    for name, _ in CASES:
        row = [next(r["verdict"] for r in results if r["variant"] == v and r["case"] == name) for v in VARIANTS]
        print(f"{name:<{width}}  " + "  ".join(f"{x:<12}" for x in row))
    for v in VARIANTS:
        ok = sum(1 for r in results if r["variant"] == v and r["verdict"] == "ok")
        print(f"{v}: {ok}/{len(CASES)} round-trip")
    if "--json" in sys.argv:
        json.dump(results, open(sys.argv[sys.argv.index("--json") + 1], "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
