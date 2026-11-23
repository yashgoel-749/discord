import { usernameSchema } from "@/lib/model";
import { usernameAvailable } from "@/server/chat";
import { actor } from "@/server/http";
import { limitRequests, protectRequest } from "@/server/request-guard";

export async function GET(request: Request) {
  return protectRequest(request, async () => {
    const userId = await actor(request);
    await limitRequests("username", userId);
    const username = usernameSchema.parse(new URL(request.url).searchParams.get("username"));
    return Response.json(
      { username, available: await usernameAvailable(username, userId) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  });
}
