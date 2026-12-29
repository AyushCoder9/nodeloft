import type { Metadata } from "next";
import { Assets } from "@/site/assets";
export const metadata: Metadata = { title: "Assets" };
export default function Page() { return <Assets />; }
