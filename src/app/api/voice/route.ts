import { AccessToken } from "livekit-server-sdk";
import { z } from "zod";
import { actor, HttpError, readBody } from "@/server/http";
import { limitRequests, protectRequest } from "@/server/request-guard";
import { voiceAdmission } from "@/server/chat";
import { readVoicePresence } from "@/server/voice-presence";

export async function GET(request: Request) {
  return protectRequest(request, async () => {
    const userId = await actor(request);
    await limitRequests("reads", userId);
    const serverId = z
      .string()
      .min(1)
      .max(128)
      .parse(new URL(request.url).searchParams.get("serverId"));
    return Response.json(await readVoicePresence({ userId, serverId }), {
      headers: { "Cache-Control": "private, no-store" },
    });
  });
}

export async function POST(request: Request) {
  return protectRequest(request, async () => {
    const userId = await actor(request);
    await limitRequests("voiceJoin", userId);
    const { roomId } = z
      .object({ roomId: z.string().min(1).max(128) })
      .parse(await readBody(request));
    const name = await voiceAdmission(userId, roomId);
    const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
    if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET)
      throw new HttpError(503, "Voice needs LiveKit credentials. Text chat is ready to use.");
    const token = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity: userId,
      name,
      ttl: "10m",
    });
    token.addGrant({
      roomJoin: true,
      room: `relay-${roomId}`,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    return Response.json(
      { token: await token.toJwt(), url: LIVEKIT_URL },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
