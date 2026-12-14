"use client";

import { useEffect } from "react";

// The 500 card. The message stays in the server log, as it did in the .NET build.
export default function Error({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="card error-card">
      <h1>500</h1>
      <p>Something went wrong. Read the message in the server log.</p>
      <a className="btn" href="/">
        Back
      </a>
    </div>
  );
}
