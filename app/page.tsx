import * as React from "react";
import Link from "next/link";
import { getSeededRepo } from "@/data/seed";
import { STATE_NAMES } from "@/components/format";

export const dynamic = "force-dynamic";

export default function HomePage({ searchParams }: { searchParams?: { q?: string | string[] } }) {
  const repo = getSeededRepo();
  const raw = searchParams?.q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  const results = q ? repo.searchBodies(q) : repo.listBodies();

  return (
    <>
      <h1>Check your local meeting notices</h1>
      <p>
        NoticeCheck watches public meeting agendas and compares when they were posted online with your state&apos;s
        open-meetings rules. Find your city council, county or school board to see its upcoming meetings.
      </p>

      <form className="search-form" action="/" method="get" role="search">
        <label htmlFor="q">Search by body name</label>
        <input id="q" name="q" type="search" defaultValue={q} autoComplete="off" placeholder="For example: Demo County School Board" />
        <button className="button" type="submit">
          Search
        </button>
      </form>

      <section aria-labelledby="results-heading">
        <h2 id="results-heading">{q ? `Results for “${q}”` : "Bodies NoticeCheck watches"}</h2>
        {results.length === 0 ? (
          <p>
            No body matches “{q}”. Try a shorter part of the name. Search by ZIP code is not available yet.
          </p>
        ) : (
          <ul className="plain-list">
            {results.map((b) => (
              <li key={b.id} className="card">
                <h3>
                  <Link href={`/bodies/${encodeURIComponent(b.id)}`}>{b.name}</Link>
                </h3>
                <p className="muted">{STATE_NAMES[b.state] ?? b.state}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p>
        Want to know how the checks work and where they can be wrong? Read <Link href="/how-it-works">How NoticeCheck works</Link>.
      </p>
    </>
  );
}
