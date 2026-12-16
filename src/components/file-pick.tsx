"use client";

import { useRef, useState } from "react";

// Two ways to give the app a paper, and the camera one is explicit.
//
// Why it is built this way: a single file input with `accept="image/*,application/pdf"`
// leaves the phone to guess, and on several Android builds it opens the video
// camera, because the accept list is not purely images. An input whose accept
// is exactly `image/*` and that carries `capture="environment"` opens the rear
// still camera, and that is a guarantee worth having for a feature whose whole
// job is photographing a sheet of paper.
//
// So: one button for the camera, one for the gallery and PDFs. The camera's
// file is copied into the real form field with DataTransfer, so the form still
// carries a single `File` and nothing about the upload changes.

export function FilePick({
  lang,
  name = "File",
  accept = "application/pdf,image/*,text/plain",
}: {
  lang: "ar" | "en";
  name?: string;
  accept?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<string | null>(null);

  function adopt(file: File | undefined) {
    if (!file) return;
    const target = fileRef.current;
    if (target) {
      try {
        const transfer = new DataTransfer();
        transfer.items.add(file);
        target.files = transfer.files;
      } catch {
        // A browser without DataTransfer keeps the name and lets the person
        // pick again with the other button; the server refuses an empty file
        // with a plain message either way.
      }
    }
    setPicked(file.name);
  }

  return (
    <div className="filepick">
      <input
        ref={fileRef}
        className="filepick-real"
        type="file"
        name={name}
        accept={accept}
        onChange={(event) => adopt(event.target.files?.[0])}
      />
      <input
        ref={cameraRef}
        className="filepick-hidden"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(event) => adopt(event.target.files?.[0])}
      />
      <div className="filepick-buttons">
        <button className="btn ghost" type="button" onClick={() => cameraRef.current?.click()}>
          {lang === "ar" ? "صوّر الورقة" : "Take the photo"}
        </button>
        <button className="btn ghost" type="button" onClick={() => fileRef.current?.click()}>
          {lang === "ar" ? "اختار ملف من الجهاز" : "Choose a file"}
        </button>
      </div>
      <span className="filepick-name">
        {picked ?? (lang === "ar" ? "مفيش ملف مختار" : "No file chosen")}
      </span>
    </div>
  );
}
