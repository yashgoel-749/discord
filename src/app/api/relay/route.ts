import { commandSchema } from "@/lib/model";
import { execute, snapshot } from "@/server/chat";
import { actor, readBody } from "@/server/http";
import { limitRequests, protectRequest } from "@/server/request-guard";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return protectRequest(request, async () => {
    const userId = await actor(request);
    await limitRequests("reads", userId);
    return Response.json(await snapshot(userId), {
      headers: { "Cache-Control": "no-store" },
    });
  });
}
export async function POST(request: Request) {
  return protectRequest(request, async () => {
    const userId = await actor(request);
    await execute(userId, commandSchema.parse(await readBody(request)));
    return Response.json(await snapshot(userId), { headers: { "Cache-Control": "no-store" } });
  });
}
