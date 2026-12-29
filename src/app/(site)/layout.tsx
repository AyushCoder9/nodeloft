import { SiteFooter, SiteHeader } from "@/site/chrome";
export default function Layout({ children }: { children: React.ReactNode }) { return <><SiteHeader /><main>{children}</main><SiteFooter /></>; }
