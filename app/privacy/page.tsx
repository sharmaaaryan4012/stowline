import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";
import { AUTHOR, OG_IMAGE, POLICY_UPDATED } from "@/lib/site";

const description = "What Stowline collects (nothing about you), and which services see your requests: Vercel, OpenFreeMap and openrouteservice.";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description,
  alternates: { canonical: "/privacy" },
  openGraph: { title: "Privacy Policy · Stowline", description, url: "/privacy", type: "website", siteName: "Stowline", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: "Privacy Policy · Stowline", description, images: [OG_IMAGE.url] },
};

export default function PrivacyPage() {
  return (
    <PageShell>
      <article className="doc">
        <h1>Privacy Policy</h1>
        <p className="meta">Last updated {POLICY_UPDATED}</p>

        <p>
          Stowline is a planning demo. It has no accounts, no sign-up, no forms and no analytics. It does not set cookies and does not
          store anything in your browser.
        </p>

        <h2>What the app knows about you</h2>
        <p>
          Nothing beyond what any web request carries. The orders, customers and locations you see are generated from a number (the day
          seed) and are not real. The seed and the step you are on are kept in the page address so you can share a plan. The Copy link
          button writes that address to your clipboard on your own device.
        </p>

        <h2>Services that see your requests</h2>
        <ul>
          <li>
            <strong>Vercel</strong> hosts the site. Like any web host it receives your IP address, browser user agent and the pages you
            request, and keeps short-lived request logs under its own privacy policy.
          </li>
          <li>
            <strong>OpenFreeMap</strong> serves the map style and tiles. Your browser loads them directly from tiles.openfreemap.org, so
            that service sees your IP address and which map tiles were requested.
          </li>
          <li>
            <strong>openrouteservice</strong> (run by HeiGIT gGmbH) plans routes. Requests to it are made by the Stowline server, not by
            your browser, and contain only the generated depot and stop coordinates. Nothing about you is sent. Most days are answered
            from a saved copy and make no request at all.
          </li>
        </ul>
        <p>Fonts are served from this site, not from a third party.</p>

        <h2>Children</h2>
        <p>Stowline is not directed at children and collects no personal information from anyone.</p>

        <h2>Changes and contact</h2>
        <p>
          If this policy changes, the date above changes with it. Questions go to Aaryan Sharma through{" "}
          <a href={AUTHOR.url}>saaryan.com</a>.
        </p>
      </article>
    </PageShell>
  );
}
