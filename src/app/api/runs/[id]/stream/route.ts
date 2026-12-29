import { route } from "@/server/http";
import { findRun, streamRun } from "@/server/runs";

export const maxDuration = 300;
export const GET = route<{ id: string }>(async ({ req, me, params }) => streamRun(await findRun(params.id, me.id), Math.max(0, Number(new URL(req.url).searchParams.get("from")) || 0), req.signal));
