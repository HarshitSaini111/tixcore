import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../lib/api.js";
import { Page, Empty, SkeletonList, inputCls } from "../components/ui.jsx";
import EventCard from "../components/EventCard.jsx";
import { useTitle } from "../lib/title.js";

const SORTS = [
  ["starts_at", "Soonest"],
  ["-starts_at", "Latest"],
  ["price", "Price ↑"],
  ["-price", "Price ↓"],
];

export default function Events() {
  useTitle("Events");
  // Filters live in the URL, so a filtered list can be shared or bookmarked.
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [city, setCity] = useState(params.get("city") ?? "");
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const sort = params.get("sort") ?? "starts_at";
  const page = Number(params.get("page") ?? 1);

  const update = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) v ? next.set(k, v) : next.delete(k);
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  };

  // Typing waits 350 ms before searching, instead of one request per key press.
  useEffect(() => {
    if (q.trim() === (params.get("q") ?? "") && city.trim() === (params.get("city") ?? "")) return; // nothing changed
    const t = setTimeout(() => update({ q: q.trim(), city: city.trim() }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, city]);

  useEffect(() => {
    setError(null);
    const query = new URLSearchParams(params);
    query.set("limit", "9");
    api(`/events?${query}`).then(setResult).catch(setError);
  }, [params]);

  return (
    <Page>
      <h1 className="font-display text-7xl uppercase leading-[0.85] sm:text-[9rem]">
        What's <span className="font-serif italic normal-case text-stage">on</span>
      </h1>

      <div className="mt-10 flex flex-col gap-3 lg:flex-row">
        <input className={`${inputCls} lg:flex-1`} placeholder="Search events or venues…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        <input className={`${inputCls} lg:w-56`} placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} aria-label="City" />
        <div className="flex gap-1 rounded-full border border-line bg-white/[0.03] p-1" role="group" aria-label="Sort">
          {SORTS.map(([value, label]) => (
            <button
              key={value}
              onClick={() => update({ sort: value === "starts_at" ? "" : value })}
              aria-pressed={sort === value}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition ${sort === value ? "bg-white text-ink" : "text-mute hover:text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="mt-12"><Empty title="Couldn't load events">{error.message}</Empty></div>
      ) : !result ? (
        <SkeletonList count={6} className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" item="h-[360px] rounded-[28px]" />
      ) : result.data.length === 0 ? (
        <div className="mt-12"><Empty title="Nothing here (yet)">Try another search or city.</Empty></div>
      ) : (
        <>
          <p className="mt-8 text-sm text-mute">{result.meta.total} event{result.meta.total === 1 ? "" : "s"}</p>
          <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {result.data.map((e, i) => <EventCard key={e.id} event={e} index={i} />)}
          </div>
          {result.meta.total_pages > 1 && (
            <div className="mt-12 flex items-center justify-center gap-3">
              <button disabled={page <= 1} onClick={() => update({ page: String(page - 1) })} className="rounded-full border border-line px-5 py-2.5 text-sm disabled:opacity-30">← Prev</button>
              <span className="text-sm text-mute">Page {page} of {result.meta.total_pages}</span>
              <button disabled={page >= result.meta.total_pages} onClick={() => update({ page: String(page + 1) })} className="rounded-full border border-line px-5 py-2.5 text-sm disabled:opacity-30">Next →</button>
            </div>
          )}
        </>
      )}
    </Page>
  );
}
