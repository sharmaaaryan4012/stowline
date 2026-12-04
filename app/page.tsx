import type { Metadata } from "next";

import { Planner } from "@/components/planner";
import { SiteFooter } from "@/components/site-footer";
import { parseFlow } from "@/lib/flow";
import { dateSeed, parseSeed } from "@/lib/rng";
import { AUTHOR, REPO_URL, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  description: SITE_DESCRIPTION,
  applicationCategory: "BusinessApplication",
  applicationSubCategory: "Logistics planning",
  operatingSystem: "Any (web browser)",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  image: `${SITE_URL}/og-image.png`,
  screenshot: `${SITE_URL}/og-image.png`,
  codeRepository: REPO_URL,
  featureList: [
    "Seeded daily orders, shareable by URL",
    "One or two trucks per day, each with its own stops and openrouteservice route (driving-hgv); a second truck only past 65% of the trailer's cube or 95% of its payload",
    "Wall-built multi-drop load: each stop unloads without moving later freight",
    "Support, braced stacks, stack-load, payload and centre of gravity checks",
    "Airbags and load bars placed for every load",
    "Four guided steps: route map, cargo and capacity check, 3D load playback, and the rules behind every box",
  ],
  author: { "@type": "Person", name: AUTHOR.name, url: AUTHOR.url },
  creator: { "@type": "Person", name: AUTHOR.name, url: AUTHOR.url },
};

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const seed = parseSeed(params.day) ?? dateSeed(new Date());
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Planner initialSeed={seed} initial={parseFlow(params)} />
      <SiteFooter />
    </>
  );
}
