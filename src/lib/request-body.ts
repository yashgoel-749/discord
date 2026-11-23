import { HttpError } from "./http-error";

export const maxRequestBodyBytes = 20000;
export const bodyReadTimeoutMs = 5000;

export function checkBodyHeaders(request: Request) {
  const length = request.headers.get("content-length");
  if (length !== null) {
    if (!/^\d+$/.test(length)) throw new HttpError(400, "Invalid Content-Length");
    if (Number(length) > maxRequestBodyBytes) throw new HttpError(413, "Request is too large");
  }
  if (
    request.method === "POST" &&
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  )
    throw new HttpError(415, "Send JSON content");
}

export async function readJsonBody(request: Request): Promise<unknown> {
  checkBodyHeaders(request);
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Request body is required");
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const chunks: Uint8Array[] = [];
  let length = 0;
  const interrupted = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      reject(new HttpError(408, "Request body took too long to arrive"));
      void reader.cancel().catch(() => {});
    }, bodyReadTimeoutMs);
  });
  const abort = () => void reader.cancel().catch(() => {});
  request.signal.addEventListener("abort", abort, { once: true });
  try {
    if (request.signal.aborted) throw new HttpError(408, "Request was interrupted");
    while (true) {
      const { done, value } = await Promise.race([reader.read(), interrupted]);
      if (request.signal.aborted) throw new HttpError(408, "Request was interrupted");
      if (done) break;
      length += value.byteLength;
      if (length > maxRequestBodyBytes) {
        void reader.cancel().catch(() => {});
        throw new HttpError(413, "Request is too large");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new HttpError(400, "Invalid JSON");
    }
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abort);
    reader.releaseLock();
  }
}
