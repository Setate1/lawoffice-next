"use client";

import { useEffect } from "react";

// The 500 card, in both languages: whoever hits it is in the middle of the
// office's work, so it says what happened, keeps the digest for us, and offers
// the one useful thing — go back and try again. The message itself stays in the
// server log, as it did in the .NET build.
export default function Error({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="card error-card">
      <h1>500</h1>
      <p>حصل خطأ والسيرفر ماردّش. جرّب تاني؛ ولو اتكرر ابعتلنا الرقم اللي تحت.</p>
      <p className="muted">Something went wrong on the server. Try again; if it repeats, send us the number below.</p>
      {error.digest ? <p className="mono small muted n">{error.digest}</p> : null}
      <button className="btn" type="button" onClick={() => window.history.back()}>
        ارجع / Back
      </button>
    </div>
  );
}
