import { presenceCommandSchema } from "@/lib/presence";
import { actorSession, readBody } from "@/server/http";
import { recordPresence } from "@/server/presence";
import { protectRequest } from "@/server/request-guard";

export async function POST(request: Request) {
  return protectRequest(request, async () => {
    const actor = await actorSession(request);
    await recordPresence(actor, presenceCommandSchema.parse(await readBody(request)));
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  });
}
