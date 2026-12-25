"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="panel max-w-prose space-y-3">
      <h1>Studio cannot reach EngiMCP</h1>
      <p>Start the server in a terminal, then try again:</p>
      <pre className="rounded-panel bg-graphite p-3 font-sans">engimcp start</pre>
      <p className="text-ash">If it is running already, check <code className="font-sans">engimcp logs</code> for the cause.</p>
      <button className="button button-primary" onClick={reset}>Try again</button>
    </div>
  );
}
