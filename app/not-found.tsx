import * as React from "react";
import Link from "next/link";

/** Shown for unknown pages and for flags that are not public. The root layout adds the header and the demo-data note. */
export default function NotFound() {
  return (
    <>
      <h1>Page not found</h1>
      <p>
        There is nothing public at this address. Findings appear here only after two volunteers have reviewed them.
      </p>
      <p>
        <Link href="/">Search for a body</Link>
      </p>
    </>
  );
}
