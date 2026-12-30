import type { MetadataRoute } from "next";
import { env } from "@/server/env";
export default function sitemap(): MetadataRoute.Sitemap { return ["", "/templates", "/gallery", "/docs", "/watch", "/engineering", "/privacy"].map((p) => ({ url: env.url + p, changeFrequency: "weekly", priority: p ? 0.7 : 1 })); }
