import type { Metadata } from "next";

import { Planner } from "@/components/planner";
import { SiteFooter } from "@/components/site-footer";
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
    "Stop order and truck route from openrouteservice (driving-hgv)",
    "Multi-drop load order: each stop unloads without moving later freight",
    "Support, stack-load, payload and centre of gravity checks",
    "3D trailer, warehouse floor and route map on one timeline",
  ],
  author: { "@type": "Person", name: AUTHOR.name, url: AUTHOR.url },
  creator: { "@type": "Person", name: AUTHOR.name, url: AUTHOR.url },
};

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const seed = parseSeed(params.day) ?? dateSeed(new Date());
  const rawStep = Array.isArray(params.step) ? params.step[0] : params.step;
  const step = rawStep && /^\d{1,4}$/.test(rawStep) ? Number(rawStep) : null;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Planner initialSeed={seed} initialStep={step} />
      <SiteFooter />
    </>
  );
}
