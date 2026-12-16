import "server-only";

// Reading a photographed paper with a vision model.
//
// The photograph leaves this server and goes to Google's Gemini API. The key
// lives in the environment (GEMINI_API_KEY) and is never sent to the browser.
// The model name is not hardcoded: Google renames models, so the app asks the
// API which Flash model it can use and remembers the answer for the process.
// GEMINI_MODEL pins one if that is ever wanted.

const API = "https://generativelanguage.googleapis.com/v1beta";

export type ScanResult = {
  title: string;
  doc_date: string;
  parties: string;
  summary: string;
  text: string;
  model: string;
};

export function scanConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

let cachedModel: string | null = null;

async function resolveModel(key: string): Promise<string> {
  const pinned = process.env.GEMINI_MODEL;
  if (pinned) return pinned;
  if (cachedModel) return cachedModel;

  const response = await fetch(`${API}/models?pageSize=200&key=${encodeURIComponent(key)}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`model list failed (${response.status})`);

  const data = (await response.json()) as {
    models?: { name?: string; supportedGenerationMethods?: string[] }[];
  };
  const usable = (data.models ?? []).filter(
    (model) =>
      typeof model.name === "string" &&
      (model.supportedGenerationMethods ?? []).includes("generateContent"),
  );
  const flash = usable.find(
    (model) => /flash/i.test(model.name as string) && !/(tts|audio|image|embedding|thinking)/i.test(model.name as string),
  );
  const chosen = (flash ?? usable[0])?.name;
  if (!chosen) throw new Error("no usable generateContent model");
  cachedModel = chosen;
  return chosen;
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
  candidates?: { content?: { parts?: { text?: string }[] } }[];
};

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function readPaper(bytes: Buffer, mimeType: string): Promise<ScanResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");

  const model = await resolveModel(key);
  const response = await fetch(`${API}/${model}:generateContent?key=${encodeURIComponent(key)}`, {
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
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`read failed (${response.status}): ${detail}`);
  }

  const payload = (await response.json()) as Payload;
  const raw = (payload.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  if (!raw) throw new Error("the model returned nothing");

  // The model is asked for JSON only, but a stray fence happens: take the
  // outermost braces and parse that.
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
