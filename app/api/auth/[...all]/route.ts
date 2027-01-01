import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth/auth";

function handle(request: Request) {
  const auth = getAuth();
  if (!auth) return Response.json({ error: "Login is not set up yet." }, { status: 503 });
  return toNextJsHandler(auth)[request.method === "POST" ? "POST" : "GET"](request);
}

export { handle as GET, handle as POST };
