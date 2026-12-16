import "server-only";

// Reading a photographed paper with a vision model.
//
// The photograph leaves this server and goes to Google's Gemini API. The key
// lives in the environment (GEMINI_API_KEY) and is never sent to the browser.
//
// The rules this file follows, learned the hard way on a free-tier key:
//
// 1. Never hardcode a model name. The catalog moves (Flash ids come and go,
//    "2.5-flash" was retired into "3.5-flash-lite" inside a year), so the model
//    is picked at runtime from what the key itself says it can call: flash-lite
//    first, then flash, then the light Gemini 4 ids, and never a thinking, pro,
//    ultra, tts, audio, image, live, embedding or omni model. The pick is cached
//    for the process and the last model that answered is tried first.
// 2. Be fast and boring. A heavy model on a free tier answers slowly and then
//    not at all. Thinking is switched off where the API accepts it, the output
//    is capped, every attempt has its own 15 second clock, and the whole read
//    is given 40 seconds: slow becomes a retry, never a hang.
// 3. Say why. Every failure carries a short reason and the API's own words, so
//    the page can name the cause instead of "no result".

const DEFAULT_BASE = "https://generativelanguage.googleapis.com/v1beta";

const ATTEMPT_TIMEOUT_MS = 15_000;
const TOTAL_BUDGET_MS = 40_000;
const MAX_ATTEMPTS = 3;
const MAX_MODELS = 2;
const MIN_ATTEMPT_MS = 4_000;
const CATALOG_TTL_MS = 10 * 60_000;
const MAX_OUTPUT_TOKENS = 1024;

export type ScanResult = {
  title: string;
  doc_date: string;
  parties: string;
  summary: string;
  text: string;
  model: string;
};

/** A model that is known to work, remembered for this server process. */
let lastGood: string | null = null;
let catalogCache: { at: number; ids: string[] } | null = null;
/** Models that refused a thinking budget, so it is not sent to them again. */
const noThinking = new Set<string>();

export function scanConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export function rememberedModel(): string | null {
  return lastGood;
}

function apiBase(): string {
  return (process.env.GEMINI_API_BASE || DEFAULT_BASE).replace(/\/+$/, "");
}

/** A failure with something the person can read and the operator can act on. */
export class ScanError extends Error {
  reason: string;
  detail: string;
  model: string;

  constructor(reason: string, detail: string, model = "") {
    super(`${reason}: ${detail}`);
    this.name = "ScanError";
    this.reason = reason;
    this.detail = detail;
    this.model = model;
  }
}

// Google answers 503 when a model is at capacity and 429 when the key's quota
// is spent; both clear on their own. 500/502/504 are the same kind of "not
// now". Anything else (404 for a name that moved, 400 for a bad request) will
// not change by repeating it.
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

/** Never these: they are not paper readers. */
const NOT_A_READER = /(thinking|pro\b|ultra|tts|audio|image|live|embedding|embed|omni|transcribe|vision|decision|guard|native-audio)/i;

/** Cheap and quick first: flash-lite, then flash, then the light Gemini 4 ids. */
function rank(id: string): number {
  let base = 50;
  if (/flash-lite/i.test(id)) base = 100;
  else if (/flash/i.test(id)) base = 90;
  else if (/hydrogen/i.test(id)) base = 80;
  else if (/lite/i.test(id)) base = 70;
  else if (/neon/i.test(id)) base = 60;
  // Inside a tier, a current family beats a legacy one: a new key is often
  // refused the 1.5/2.0/2.5 models outright.
  const legacy = /(^|\/)(gemini-)?(1\.5|2\.0|2\.5)/i.test(id) ? 5 : 0;
  return base - legacy;
}

const PROMPT = `أنت مساعد في مكتب محاماة مصري. أمامك صورة ورقة من ملف قضية.
اقرأ الورقة وارجع JSON فقط، بدون أي كلام قبله أو بعده، بالمفاتيح التالية:
{"title": "اسم مختصر للورقة كما يُكتب في فهرس المستندات، مثل: إعلان بالجلسة، محضر جلسة، صحيفة دعوى", "doc_date": "تاريخ الورقة بصيغة YYYY-MM-DD أو فراغ لو مش واضح", "parties": "أسماء الأطراف المذكورة، مفصولة بفاصلة", "summary": "سطر واحد يلخص الورقة", "text": "نص الورقة كامل كما هو مكتوب"}
قواعد مهمة:
- لو حاجة مش واضحة أو مش مقروءة، اكتب مكانها [غير واضح] بدل ما تخمّن.
- التاريخ لو مش مؤكد سيبه فراغ.
- متضيفش أي معلومة مش مكتوبة في الورقة.
- النص العربي زي ما هو، من غير تصحيح إملائي.`;

type Payload = {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
};

/** The API's own words, when it gives us any. */
function apiMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string; status?: string } };
    const message = parsed.error?.message;
    if (message) return message.replace(/\s+/g, " ").trim().slice(0, 200);
  } catch {
    // not JSON: fall through to the raw text
  }
  return body.replace(/\s+/g, " ").trim().slice(0, 200);
}

/** The models this key can actually call, cheapest first. */
async function catalog(key: string): Promise<string[]> {
  const now = Date.now();
  if (catalogCache && now - catalogCache.at < CATALOG_TTL_MS) return catalogCache.ids;

  const response = await fetch(`${apiBase()}/models?pageSize=1000&key=${encodeURIComponent(key)}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const body = await response.text();
  if (!response.ok) throw new ScanError("catalog_failed", `HTTP ${response.status} ${apiMessage(body)}`);

  const data = JSON.parse(body) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] };
  const ids = (data.models ?? [])
    .filter((model) => (model.supportedGenerationMethods ?? []).includes("generateContent"))
    .map((model) => String(model.name ?? "").replace(/^models\//, ""))
    .filter((id) => id.length > 0 && !NOT_A_READER.test(id))
    .sort((a, b) => rank(b) - rank(a) || a.localeCompare(b));

  catalogCache = { at: now, ids };
  return ids;
}

async function ask(
  model: string,
  key: string,
  bytes: Buffer,
  mimeType: string,
  timeoutMs: number,
  withThinkingOff: boolean,
): Promise<string> {
  const generationConfig: Record<string, unknown> = {
    temperature: 0,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    responseMimeType: "application/json",
  };
  if (withThinkingOff) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  let response: Response;
  try {
    response = await fetch(`${apiBase()}/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: PROMPT },
              { inline_data: { mime_type: mimeType, data: bytes.toString("base64") } },
            ],
          },
        ],
        generationConfig,
      }),
    });
  } catch (error) {
    const name = (error as { name?: string }).name ?? "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new ScanError("timeout", `no answer in ${Math.round(timeoutMs / 1000)}s`, model);
    }
    throw new ScanError("network", String((error as Error).message ?? error).slice(0, 160), model);
  }

  if (!response.ok) {
    const body = await response.text();
    const detail = apiMessage(body);
    // A model that does not take a thinking budget says so; ask again without
    // it rather than spending an attempt on a request we can fix ourselves.
    if (response.status === 400 && withThinkingOff && /thinking/i.test(detail)) {
      noThinking.add(model);
      return ask(model, key, bytes, mimeType, timeoutMs, false);
    }
    const reason =
      response.status === 429 ? "quota" : RETRY_STATUS.has(response.status) ? "busy" : `HTTP ${response.status}`;
    throw new ScanError(reason, detail, model);
  }

  const payload = (await response.json()) as Payload;
  const blocked = payload.promptFeedback?.blockReason;
  if (blocked) throw new ScanError("blocked", blocked, model);

  const candidate = payload.candidates?.[0];
  const raw = (candidate?.content?.parts ?? []).map((part) => part.text ?? "").join("").trim();
  if (!raw) {
    throw new ScanError(
      "empty",
      candidate?.finishReason ? `finishReason ${candidate.finishReason}` : "no candidates",
      model,
    );
  }
  return raw;
}

export async function readPaper(bytes: Buffer, mimeType: string): Promise<ScanResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ScanError("not_configured", "GEMINI_API_KEY is not set");

  const deadline = Date.now() + TOTAL_BUDGET_MS;

  let listed: string[] = [];
  let catalogNote = "";
  try {
    listed = await catalog(key);
  } catch (error) {
    catalogNote = error instanceof ScanError ? `${error.reason} ${error.detail}` : String(error);
  }

  const queue: string[] = [];
  const pinned = process.env.GEMINI_MODEL;
  if (pinned) queue.push(pinned);
  if (lastGood) queue.push(lastGood);
  for (const id of listed) queue.push(id);
  const models = [...new Set(queue)].slice(0, MAX_MODELS);

  if (models.length === 0) {
    throw new ScanError("no_model", catalogNote || "the key listed no model that can generateContent");
  }

  const failures: string[] = [];
  let attempts = 0;
  let busy = false;

  for (const model of models) {
    for (let triesForModel = 0; triesForModel < 2 && attempts < MAX_ATTEMPTS; triesForModel += 1) {
      const remaining = deadline - Date.now();
      if (remaining < MIN_ATTEMPT_MS) {
        busy = true;
        break;
      }
      attempts += 1;
      try {
        const raw = await ask(
          model,
          key,
          bytes,
          mimeType,
          Math.min(ATTEMPT_TIMEOUT_MS, remaining),
          !noThinking.has(model),
        );
        lastGood = model;
        return parse(raw, model);
      } catch (error) {
        const failure = error instanceof ScanError ? error : new ScanError("request_failed", String(error), model);
        failures.push(`${model}: ${failure.reason} ${failure.detail}`.trim());
        if (failure.reason === "blocked") throw failure;
        if (failure.reason === "busy" || failure.reason === "timeout" || failure.reason === "network") {
          busy = true;
          continue;
        }
        break;
      }
    }
    if (Date.now() > deadline - MIN_ATTEMPT_MS) {
      busy = true;
      break;
    }
  }

  throw new ScanError(
    busy ? "busy" : "read_failed",
    failures.join(" | ").slice(0, 400) || catalogNote || "no model answered",
  );
}

/** The model is asked for JSON only, but a stray fence happens. */
function parse(raw: string, model: string): ScanResult {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  const slice = start >= 0 && end > start ? raw.slice(start, end + 1) : raw;

  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(slice) as Record<string, unknown>;
  } catch {
    // Not JSON at all: keep the text it did read, so nothing is thrown away.
    parsed = { text: raw };
  }

  return {
    title: clean(parsed.title),
    doc_date: clean(parsed.doc_date),
    parties: clean(parsed.parties),
    summary: clean(parsed.summary),
    text: clean(parsed.text) || raw,
    model,
  };
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// ---------------------------------------------------------------------------
// The check page's two probes
// ---------------------------------------------------------------------------

export type ModelProbe = { total: number; usable: string[]; error: string };

/** The id the scanner would use right now, for the check page. */
export async function pickModel(): Promise<string> {
  const pinned = process.env.GEMINI_MODEL;
  if (pinned) return pinned;
  if (lastGood) return lastGood;
  const key = process.env.GEMINI_API_KEY;
  if (!key) return "";
  try {
    const ids = await catalog(key);
    return ids[0] ?? "";
  } catch {
    return "";
  }
}

/** What the key can actually call, straight from Google. */
export async function probeModels(): Promise<ModelProbe> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { total: 0, usable: [], error: "GEMINI_API_KEY is not set" };
  try {
    const response = await fetch(`${apiBase()}/models?pageSize=1000&key=${encodeURIComponent(key)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.text();
    if (!response.ok) return { total: 0, usable: [], error: `HTTP ${response.status} ${apiMessage(body)}` };
    const data = JSON.parse(body) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] };
    const all = data.models ?? [];
    const usable = all
      .filter((model) => (model.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((model) => String(model.name ?? "").replace(/^models\//, ""))
      .filter(Boolean);
    return { total: all.length, usable, error: "" };
  } catch (error) {
    return { total: 0, usable: [], error: String(error).slice(0, 160) };
  }
}

/** One text-only generateContent, so a model id is proven before a photo is. */
export async function probeGenerate(model: string): Promise<{ model: string; status: number; detail: string }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { model, status: 0, detail: "GEMINI_API_KEY is not set" };
  try {
    const response = await fetch(`${apiBase()}/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Reply with the single word: ok" }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 32 },
      }),
    });
    const body = await response.text();
    return { model, status: response.status, detail: response.ok ? body.slice(0, 120) : apiMessage(body) };
  } catch (error) {
    return { model, status: 0, detail: String(error).slice(0, 160) };
  }
}
