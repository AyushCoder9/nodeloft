import type { Metadata } from "next";
import { SettingsForm } from "@/site/settings";
import { needMe } from "@/server/auth";
import { DAILY, type Metric, usageToday } from "@/server/limits";
export const metadata: Metadata = { title: "Settings" };
export default async function Page() {
  const me = (await needMe()), used = await usageToday(me.id);
  return <><h1 className="text-2xl font-semibold">Settings</h1><p className="mb-10 mt-1 text-dim">{me.guest ? "Guest workspace" : me.email}</p><SettingsForm guest={me.guest} usage={(Object.keys(DAILY) as Metric[]).map((m) => ({ label: DAILY[m].label, used: used[m] ?? 0, limit: me.guest ? DAILY[m].guest : DAILY[m].user }))} /></>;
}
