import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";
import { AUTHOR, OG_IMAGE, POLICY_UPDATED, REPO_URL } from "@/lib/site";

const description = "Terms for using Stowline, a free route-aware trailer loading demo with generated orders. Not for real dispatch or load securement decisions.";

export const metadata: Metadata = {
  title: "Terms of Service",
  description,
  alternates: { canonical: "/terms" },
  openGraph: { title: "Terms of Service · Stowline", description, url: "/terms", type: "website", siteName: "Stowline", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: "Terms of Service · Stowline", description, images: [OG_IMAGE.url] },
};

export default function TermsPage() {
  return (
    <PageShell>
      <article className="doc">
        <h1>Terms of Service</h1>
        <p className="meta">Last updated {POLICY_UPDATED}</p>

        <p>
          Stowline is a free demonstration of route-aware trailer loading, built by Aaryan Sharma. By using the site you agree to these
          terms.
        </p>

        <h2>What it is</h2>
        <p>
          Every day in Stowline is generated from a seed. Customers, orders, cartons and weights are made up, and the delivery locations are
          generic points in commercial areas, not real businesses. Routes come from openrouteservice or, when it is unavailable, from a
          straight-line approximation that is labelled as such.
        </p>

        <h2>Not for real operations</h2>
        <p>
          The trailer dimensions, payload, axle positions and stacking limits are typical figures and approximations. Stowline does not
          check lateral balance, load securement, hazardous materials or legal axle weights. Do not use its plans to load, secure, route or
          dispatch a real vehicle.
        </p>

        <h2>No warranty</h2>
        <p>
          The site is provided as is, without any warranty, and may change or go offline at any time. To the extent the law allows, the
          author is not liable for any loss arising from its use.
        </p>

        <h2>Fair use</h2>
        <p>Do not try to disrupt the site, overload its routing endpoint, or use it to reach other services.</p>

        <h2>Code and credits</h2>
        <p>
          The <a href={REPO_URL}>source code</a> is public to read. It has no open-source license, so all rights are reserved. Map data
          © OpenStreetMap contributors, map style and tiles by OpenFreeMap and OpenMapTiles, routing by openrouteservice.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about these terms go to Aaryan Sharma through <a href={AUTHOR.url}>saaryan.com</a>.
        </p>
      </article>
    </PageShell>
  );
}
