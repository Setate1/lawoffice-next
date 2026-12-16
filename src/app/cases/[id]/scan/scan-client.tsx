"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { saveScanAction } from "@/app/upload-actions";

// Photograph a paper, let the model read it, then correct what it read.
//
// The photograph is downscaled here before it leaves the phone: a camera
// picture is 4000px wide, the model is charged by the tile, and nothing is
// gained by sending it that big. 1600px on the long edge keeps handwriting
// readable and cuts the cost of a page to a fraction of a cent.
//
// Nothing is saved until the button at the bottom is pressed. If the read
// fails, the fields stay empty and it is still a plain upload with a typed
// title: the feature can never block the simple path.

const LONG_EDGE = 1600;

type Read = {
  title: string;
  doc_date: string;
  parties: string;
  summary: string;
  text: string;
};

const T = {
  ar: {
    pick: "صوّر الورقة أو اختار صورة",
    camera: "صوّر بالكاميرا",
    choose: "اختار صورة أو PDF من الجهاز",
    reading: "بيمسح…",
    readingHint: "بنقرا الورقة… ثانية واحدة.",
    stillReading: "الموديل بطيء شوية، لسه بنحاول…",
    read: "امسح الورقة",
    retry: "امسح تاني",
    title: "اسم المستند",
    date: "تاريخ الورقة",
    parties: "الأطراف",
    summary: "ملخص",
    text: "نص الورقة (عدّله لو فيه غلط)",
    note: "ملاحظة على النسخة (اختياري)",
    save: "احفظ الورقة على القضية",
    saveFailed: "مش قادر أوصل للسيرفر. جرّب تحفظ تاني.",
    saving: "بحفظ…",
    fromPhoto: "اللي اتكتب فوق جه من الصورة — راجعه قبل الحفظ",
    notConfigured: "المسح مش مفعّل على السيرفر دلوقتي. تقدر تكتب اسم المستند والنص بنفسك وتحفظ عادي.",
    failed: "المسح مجابش نتيجة. جرّب صورة أوضح، أو اكتب الاسم والنص بنفسك.",
    busy: "موديل القراءة مشغول دلوقتي عند جوجل. استنى ثانيتين واضغط «امسح الورقة» تاني.",
    quota: "المفتاح وصل حده المسموح من جوجل دلوقتي. جرّب بعد شوية، أو كلّمنا نزوّد الحد.",
    noFile: "اختار صورة الأول.",
    tooBig: "الصورة كبيرة. جرّب تاني، هي بتصغر لوحدها.",
  },
  en: {
    pick: "Photograph the paper, or choose a picture",
    camera: "Take the photo",
    choose: "Choose an image or PDF",
    reading: "Scanning…",
    readingHint: "Reading the paper… one moment.",
    stillReading: "The model is slow, still trying…",
    read: "Scan the paper",
    retry: "Scan again",
    title: "Document name",
    date: "Paper date",
    parties: "Parties",
    summary: "Summary",
    text: "The paper's text (fix anything wrong)",
    note: "Note on this version (optional)",
    save: "Save the paper onto the case",
    saveFailed: "Could not reach the server. Try saving again.",
    saving: "Saving…",
    fromPhoto: "What is written above came from the picture — check it before saving",
    notConfigured: "Scanning is not switched on for this server yet. You can type the document name and the text and save as usual.",
    failed: "The scan came back empty. Try a clearer picture, or type the name and text yourself.",
    busy: "The reading model is busy at Google's end right now. Wait a moment and press the button again.",
    quota: "The key has hit Google's limit for now. Try again later, or ask us to raise it.",
    noFile: "Choose a picture first.",
    tooBig: "That picture is too large. Try again, it is shrunk automatically.",
  },
};

async function shrink(file: File): Promise<File> {
  if (!/^image\//.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((value) => resolve(value), "image/jpeg", 0.86),
    );
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function ScanClient({
  caseId,
  caseNo,
  lang,
}: {
  caseId: number;
  caseNo: string;
  lang: "ar" | "en";
}) {
  const s = T[lang];
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  // A scan that is retrying can run for ten seconds. After a while the line
  // under the button admits that, so the wait never looks like a hang.
  const [slow, setSlow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [parties, setParties] = useState("");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!reading) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [reading]);

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    if (!picked) return;
    setMessage(null);
    setRead(null);
    setTitle("");
    setDate("");
    setParties("");
    setSummary("");
    setBody("");
    const small = await shrink(picked);
    setFile(small);
    setPreview(URL.createObjectURL(small));
  }

  async function onRead() {
    if (!file) {
      setMessage({ kind: "error", text: s.noFile });
      return;
    }
    setReading(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.set("caseId", String(caseId));
      form.set("File", file, file.name);
      const response = await fetch("/api/scan", { method: "POST", body: form });
      // Read the body as text first: a platform timeout answers with an HTML
      // page, and JSON.parse on that would have thrown us into the generic
      // sentence with nothing to show for it.
      const text = await response.text();
      const empty: Read = { title: "", doc_date: "", parties: "", summary: "", text: "" };
      let data: Read & { ok?: boolean; error?: string; reason?: string; detail?: string } = { ...empty };
      try {
        data = JSON.parse(text) as typeof data;
      } catch {
        data = {
          ...empty,
          ok: false,
          error: "read_failed",
          reason: response.status === 504 || response.status === 0 ? "timeout" : `HTTP ${response.status}`,
          detail: text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120),
        };
      }
      if (!response.ok || !data.ok) {
        if (data.error === "not_configured") {
          setMessage({ kind: "info", text: s.notConfigured });
        } else {
          // A model at capacity is not a fault of the paper: say so plainly.
          if (data.reason === "busy" || data.reason === "timeout") {
            setMessage({ kind: "info", text: s.busy });
          } else if (data.reason === "quota") {
            setMessage({ kind: "info", text: s.quota });
          } else {
            // Anything else: name what actually happened, in the API's words.
            const why = [data.reason, data.detail].filter(Boolean).join(": ").slice(0, 160);
            setMessage({ kind: "error", text: why ? `${s.failed} (${why})` : s.failed });
          }
        }
        return;
      }
      setRead({ title: data.title, doc_date: data.doc_date, parties: data.parties, summary: data.summary, text: data.text });
      setTitle(data.title || "");
      setDate(data.doc_date || "");
      setParties(data.parties || "");
      setSummary(data.summary || "");
      setBody(data.text || "");
      setMessage({ kind: "info", text: s.fromPhoto });
    } catch {
      setMessage({ kind: "error", text: s.failed });
    } finally {
      setReading(false);
    }
  }

  async function onSave() {
    if (!file) {
      setMessage({ kind: "error", text: s.noFile });
      return;
    }
    setSaving(true);
    setMessage(null);
    const form = new FormData();
    form.set("caseId", String(caseId));
    form.set("Title", title);
    form.set("Body", body);
    form.set("Note", note);
    form.set("File", file, file.name);
    try {
      // The action answers instead of redirecting, so a failed save says why
      // on this page rather than looking like a button that did nothing.
      const result = await saveScanAction(form);
      if (result.ok) {
        router.push(`/documents/${result.documentId}?v=${result.version}&new=1`);
        return;
      }
      setMessage({ kind: "error", text: result.message });
    } catch {
      setMessage({ kind: "error", text: s.saveFailed });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={reading ? "scan scan-busy" : "scan"} aria-busy={reading}>
      <section className="card">
        <div className="card-head">
          <h2>{s.pick}</h2>
          <span className="muted small n">{caseNo}</span>
        </div>
        <div className="card-form">
          {/* Two inputs, two buttons. The camera one is exactly `image/*` with
              `capture="environment"`, which is what makes Android open the rear
              still camera; a mixed accept list is what opened the video camera
              before. The other one keeps the gallery and PDFs reachable. */}
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            onChange={onPick}
            className="filepick-real"
          />
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={onPick}
            className="filepick-hidden"
          />
          <div className="filepick-buttons scan-pick">
            <button className="btn ghost" type="button" onClick={() => cameraRef.current?.click()}>
              {s.camera}
            </button>
            <button className="btn ghost" type="button" onClick={() => fileRef.current?.click()}>
              {s.choose}
            </button>
          </div>
          {preview ? (
            <div className="scan-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="" />
            </div>
          ) : null}
          <div className="scan-actions">
            <button className="btn scan-read" type="button" onClick={onRead} disabled={reading || !file}>
              {reading ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  {s.reading}
                </>
              ) : read ? (
                s.retry
              ) : (
                s.read
              )}
            </button>
          </div>
          {reading ? (
            <p className="scan-progress" role="status" aria-live="polite">
              {slow ? s.stillReading : s.readingHint}
            </p>
          ) : null}
          {message ? <p className={`banner ${message.kind === "error" ? "error" : "ok"} scan-banner`}>{message.text}</p> : null}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{s.text}</h2>
        </div>
        <div className="card-form">
          <label className="field">
            {s.title}
            <input type="text" value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <div className="form-row">
            <label className="field">
              {s.date}
              <input type="text" value={date} placeholder="2026-12-15" onChange={(event) => setDate(event.target.value)} />
            </label>
            <label className="field">
              {s.parties}
              <input type="text" value={parties} onChange={(event) => setParties(event.target.value)} />
            </label>
            <label className="field">
              {s.summary}
              <input type="text" value={summary} onChange={(event) => setSummary(event.target.value)} />
            </label>
          </div>
          <label className="field">
            {s.note}
            <input type="text" value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} />
          </label>
          <textarea
            className="scan-text"
            value={body}
            rows={14}
            onChange={(event) => setBody(event.target.value)}
            dir="rtl"
          />
          <button className="btn wide" type="button" onClick={onSave} disabled={saving || !file}>
            {saving ? s.saving : s.save}
          </button>
        </div>
      </section>
    </div>
  );
}
