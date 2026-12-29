import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = { title: "Privacy" };
export const dynamic = "force-static";
export default function Page() {
  return <article className="prose mx-auto max-w-3xl px-4 py-14 sm:px-6"><h1 className="text-4xl font-semibold sm:text-5xl">Privacy</h1><p className="text-lg">Nodeloft is a personal project. It has no adverts, does not sell data and does not track you across websites.</p>
    <h2>What is stored</h2><ul><li>Your workflows, files, results and conversations with the agent, until you delete them.</li><li>Your name, email address and picture, if you sign in with Google or GitHub.</li><li>Your provider keys, encrypted, if you add them.</li><li>Counters for daily limits, and a scrambled fingerprint of your network address, both deleted after three days.</li><li>The network address and browser name of each session, for security, until it ends.</li></ul>
    <h2>Guests</h2><p>Guest files are deleted after 24 hours. Guest workspaces that are not used for 14 days are deleted.</p>
    <h2>Who processes your content</h2><p>When you run an AI node, its input is sent to the provider of the chosen model:</p><ul><li><strong>Google</strong> for Gemini. Free Gemini use may be reviewed and used by Google to improve its products, so do not put confidential material into free text nodes. Using your own paid key changes this under Google&apos;s terms.</li><li><strong>Cloudflare</strong> for FLUX images and transcription.</li><li><strong>Anthropic</strong> or <strong>OpenAI</strong>, only when you add your own key and choose their models.</li></ul><p>The site runs on Vercel, the database on Neon in Singapore, and files are kept by Cloudflare.</p>
    <h2>What others can see</h2><p>Everything is private until you publish. A published app shows its example results and the files in them to anyone who can open it. Your name is shown as the author.</p>
    <h2>Your choices</h2><p>In <Link href="/settings">Settings</Link> you can export everything or delete your account, which removes your workflows, files and keys.</p></article>;
}
