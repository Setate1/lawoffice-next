import "server-only";

// Reading a photographed paper with a vision model.
//
// The photograph leaves this server and goes to Google's Gemini API. The key
// lives in the environment (GEMINI_API_KEY) and is never sent to the browser.
//
// Two things bit us in production, and both are handled here now:
//
// 1. Model names move. The app used to ask the API for "the first Flash model"
//    and call it. That is how it ended up asking for a model that had been
//    deprecated and re-routed, and the reader got a generic "no result". Now
//    there is an ordered list of current text models that take an image and
//    answer JSON, the first one that works is remembered for the process, and
//    the catalog is only a last resort.
// 2. The reason was invisible. Every failure now carries a short reason and the
//    API's own message, so the page can say what went wrong instead of "empty".

const DEFAULT_BASE = "https://generativelanguage.googleapis.com/v1beta";

export type ScanResult = {
  title: string;
  doc_date: string;
  parties: string;
  summary: string;
  text: string;
  model: string;
};

/** Current text models that accept an image and can answer JSON, best first. */
const PREFERRED = [
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
];

/** A model that is known to work, remembered for this server process. */
let chosen: string | null = null;

// Google answers 503 when a model is at capacity and 429 when the key's quota
// is spent; both clear on their own, so the same model is worth asking again.
// Anything else (404 for a name that moved, 400 for a bad request) will not
// change by repeating it, so that model is skipped straight away.
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
const ATTEMPTS = 3;
const BACKOFF_MS = [400, 1200];
/** A request that has been going this long stops trying more models. */
const DEADLINE_MS = 45_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function scanConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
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

async function askModel(model: string, key: string, bytes: Buffer, mimeType: string): Promise<string> {
  let lastBusy: ScanError | null = null;

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const response = await fetch(`${apiBase()}/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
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
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      const retryable = RETRY_STATUS.has(response.status);
      // 429 is the key's quota, not the model's mood: repeating it on the same
      // model only burns time, so it moves on to the next model straight away.
      const reason = response.status === 429 ? "quota" : retryable ? "busy" : `HTTP ${response.status}`;
      const failure = new ScanError(reason, apiMessage(body), model);
      if (!retryable) throw failure;
      // A spent quota is spent for this model: hand it to the next one now.
      if (reason === "quota") throw failure;
      lastBusy = failure;
      if (attempt < ATTEMPTS - 1) await sleep(BACKOFF_MS[attempt] ?? 1200);
      continue;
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

  throw lastBusy ?? new ScanError("busy", "no answer", model);
}

/** The model that last answered, for the check page. */
export function rememberedModel(): string | null {
  return chosen;
}

/** What the key can actually call, straight from Google, for the check page. */
export type ModelProbe = { total: number; usable: string[]; error: string };

export async function probeModels(): Promise<ModelProbe> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { total: 0, usable: [], error: "GEMINI_API_KEY is not set" };
  try {
    const response = await fetch(`${apiBase()}/models?pageSize=1000&key=${encodeURIComponent(key)}`, {
      cache: "no-store",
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
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Reply with the single word: ok" }] }],
      }),
    });
    const body = await response.text();
    return {
      model,
      status: response.status,
      detail: response.ok ? body.slice(0, 120) : apiMessage(body),
    };
  } catch (error) {
    return { model, status: 0, detail: String(error).slice(0, 160) };
  }
}

/** The catalog, only when every known model has failed. */
async function catalogCandidate(key: string): Promise<string | null> {
  try {
    const response = await fetch(`${apiBase()}/models?pageSize=200&key=${encodeURIComponent(key)}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      models?: { name?: string; supportedGenerationMethods?: string[] }[];
    };
    const usable = (data.models ?? []).filter(
      (model) =>
        typeof model.name === "string" &&
        (model.supportedGenerationMethods ?? []).includes("generateContent") &&
        !/(tts|audio|image|live|thinking|embedding|transcribe|omni|decision|vision)/i.test(model.name),
    );
    const flash = usable.find((model) => /flash/i.test(model.name as string));
    const picked = (flash ?? usable[0])?.name;
    if (!picked) return null;
    const short = picked.replace(/^models\//, "");
    return PREFERRED.includes(short) ? null : short;
  } catch {
    return null;
  }
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function readPaper(bytes: Buffer, mimeType: string): Promise<ScanResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ScanError("not_configured", "GEMINI_API_KEY is not set");

  const pinned = process.env.GEMINI_MODEL;
  const order = pinned ? [pinned] : [chosen, ...PREFERRED].filter((model): model is string => Boolean(model));
  const tried: string[] = [];
  const failures: string[] = [];
  let last: ScanError | null = null;

  const attempt = async (model: string): Promise<ScanResult | null> => {
    if (tried.includes(model)) return null;
    tried.push(model);
    try {
      const raw = await askModel(model, key, bytes, mimeType);
      chosen = model;
      return parse(raw, model);
    } catch (error) {
      const failure = error instanceof ScanError ? error : new ScanError("request_failed", String(error), model);
      last = failure;
      failures.push(`${model}: ${failure.reason} ${failure.detail}`.trim());
      // A blocked prompt is blocked for every model: stop asking.
      if (failure.reason === "blocked") throw failure;
      return null;
    }
  };

  const deadline = Date.now() + DEADLINE_MS;

  for (const model of order) {
    if (Date.now() > deadline) break;
    const result = await attempt(model);
    if (result) return result;
  }

  if (Date.now() < deadline) {
    const fromCatalog = await catalogCandidate(key);
    if (fromCatalog) {
      const result = await attempt(fromCatalog);
      if (result) return result;
    }
  }

  throw new ScanError(
    last ? (last as ScanError).reason : "no_model",
    failures.join(" | ").slice(0, 400) || "no model answered",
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
