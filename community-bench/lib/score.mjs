/**
 * Scoring, deterministic: no judge model, so a result means the same thing on
 * every machine and anyone can re-check it from the dataset.
 */

/** Drop a reasoning block some models print before the answer. */
export function stripThinking(text) {
  return String(text ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^[\s\S]*?<\/think>/i, '') // an opening tag the template already consumed
    .trim();
}

const norm = (s) => String(s).toLowerCase().normalize('NFKC').replace(/\s+/g, ' ');

/**
 * A recall answer is right when it contains one of `expect` and none of
 * `reject` (the stale value of a fact that changed).
 */
export function scoreRecall(answer, question) {
  const a = norm(stripThinking(answer));
  if (!a) return false;
  const hit = question.expect.some((e) => a.includes(norm(e)));
  const stale = (question.reject ?? []).some((r) => a.includes(norm(r)));
  return hit && !stale;
}

/** First JSON object found in a text, or null. */
export function firstJsonObject(text) {
  const s = stripThinking(text).replace(/```(?:json)?/gi, '');
  for (let start = s.indexOf('{'); start >= 0; start = s.indexOf('{', start + 1)) {
    let depth = 0;
    let inStr = false;
    for (let i = start; i < s.length; i++) {
      const c = s[i];
      if (inStr) {
        if (c === '\\') i++;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try {
          return JSON.parse(s.slice(start, i + 1));
        } catch {
          break; // not JSON after all: try the next opening brace
        }
      }
    }
  }
  return null;
}

/**
 * The call a model made, in one shape for both modes:
 * `{ name: string | null, args: object }`, `name: null` when it called nothing.
 */
export function callFromNative(message) {
  const tc = message?.tool_calls?.[0];
  if (!tc) return { name: null, args: {} };
  let args = tc.function?.arguments ?? {};
  if (typeof args === 'string') {
    try {
      args = JSON.parse(args || '{}');
    } catch {
      args = { __unparsed: args };
    }
  }
  return { name: tc.function?.name ?? null, args };
}

export function callFromPrompted(text) {
  const obj = firstJsonObject(text);
  if (!obj || typeof obj !== 'object') return { name: null, args: {} };
  const name = typeof obj.tool === 'string' && obj.tool ? obj.tool : null;
  return { name, args: obj.arguments && typeof obj.arguments === 'object' ? obj.arguments : {} };
}

/** Score one tool case. */
export function scoreToolCall(call, testCase) {
  const rightTool = call.name === testCase.tool;
  let argsOk = true;
  for (const [key, want] of Object.entries(testCase.args ?? {})) {
    const got = call.args?.[key];
    if (typeof want === 'number') argsOk &&= Number(got) === want;
    else argsOk &&= got !== undefined && norm(got).includes(norm(want));
  }
  return { rightTool, argsOk: rightTool && argsOk, ok: rightTool && argsOk };
}
