import { needMe } from "@/server/auth";
import { AppShell } from "@/ui/shell";
export default async function Layout({ children }: { children: React.ReactNode }) {
  const me = await needMe();
  return <AppShell me={{ name: me.name, email: me.email, image: me.image, guest: me.guest }}>{children}</AppShell>;
}
