import { Planner } from "@/components/planner";
import { dateSeed, parseSeed } from "@/lib/rng";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const seed = parseSeed(params.day) ?? dateSeed(new Date());
  const rawStep = Array.isArray(params.step) ? params.step[0] : params.step;
  const step = rawStep && /^\d{1,4}$/.test(rawStep) ? Number(rawStep) : null;
  return <Planner initialSeed={seed} initialStep={step} />;
}
