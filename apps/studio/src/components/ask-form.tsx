/** Works without JavaScript too: it is a plain search form. */
export function AskForm({ question = "", big }: { question?: string; big?: boolean }) {
  return (
    <form action="/ask" role="search" className={`flex max-w-2xl flex-wrap gap-2 ${big ? "mt-6" : ""}`}>
      <label htmlFor="ask-q" className="sr-only">Ask in your own words</label>
      <input id="ask-q" name="q" type="search" required maxLength={500} defaultValue={question} autoComplete="off" placeholder="Such as: beam 6 m with 10 kN, or explain a transistor" className="field min-h-12 flex-1 basis-64" />
      <button className="button button-primary min-h-12 px-6">Ask</button>
    </form>
  );
}
