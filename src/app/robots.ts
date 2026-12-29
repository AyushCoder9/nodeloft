import type { MetadataRoute } from "next";
import { env } from "@/server/env";
export default function robots(): MetadataRoute.Robots { return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/w/", "/home", "/settings", "/assets", "/workflows"] }, sitemap: `${env.url}/sitemap.xml` }; }
