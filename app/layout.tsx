import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "NoticeCheck",
  description: "Checks public meeting notices against state open-meetings rules. Not legal advice.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="wrap">
            <Link className="site-name" href="/">
              NoticeCheck
            </Link>
            <nav className="site-nav" aria-label="Main">
              <ul>
                <li>
                  <Link href="/">Search</Link>
                </li>
                <li>
                  <Link href="/rules">Rules library</Link>
                </li>
                <li>
                  <Link href="/how-it-works">How NoticeCheck works</Link>
                </li>
              </ul>
            </nav>
          </div>
        </header>
        <div className="demo-note" role="note">
          <div className="wrap">
            <p>
              <strong>Demo data.</strong> Every body, meeting and notice on this site is made up for the demo. No real
              government is described.
            </p>
          </div>
        </div>
        <main id="main" className="wrap">
          {children}
        </main>
        <footer className="site-footer">
          <div className="wrap">
            <p>
              NoticeCheck compares what is posted on government websites with state open-meetings rules. It is not legal
              advice. <Link href="/how-it-works">How NoticeCheck works</Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
