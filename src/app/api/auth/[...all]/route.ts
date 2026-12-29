import { addToCounter } from "@/server/limits";
import { getAuth } from "@/server/auth";
import { networkOf } from "@/server/http";

const handle = async (req: Request) => {
  // Limits how many guest sessions one network can open in a day.
  if (req.method === "POST" && req.url.includes("/sign-in/anonymous") && !(await addToCounter(`net:${networkOf(req)}`, "guest", 1, 40))) return Response.json({ message: "Too many guest sessions from this network today. Please sign in." }, { status: 429 });
  return (await getAuth()).handler(req);
};
export { handle as GET, handle as POST };
