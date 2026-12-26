import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { supabase } from "./env";

const BUCKET = process.env.SUPABASE_BUCKET ?? "uploads";
const MAX_BYTES = 4 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };



/** Saves an uploaded screenshot or bill. Returns its path, or null when no file was chosen. */
export async function saveUpload(folder: "proofs" | "bills", memberId: string, file: File | null): Promise<string | null> {
  if (!file || file.size === 0) return null;
  const ext = TYPES[file.type];
  if (!ext) throw new Error("Please attach a photo (JPG, PNG) or a PDF.");
  if (file.size > MAX_BYTES) throw new Error("The file is too big. Please keep it under 4 MB.");
  const path = `${folder}/${memberId}/${randomUUID()}.${ext}`;
  const bytes = Buffer.from(await file.arrayBuffer());
  const sb = supabase();
  if (sb) {
    const put = () => fetch(`${sb.url}/storage/v1/object/${BUCKET}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sb.key}`, apikey: sb.key, "Content-Type": file.type },
      body: bytes,
      signal: AbortSignal.timeout(30_000),
    });
    let res = await put();
    if (!res.ok && /bucket not found/i.test(await res.clone().text())) {
      // First upload ever: create the private bucket, then try again.
      await fetch(`${sb.url}/storage/v1/bucket`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sb.key}`, apikey: sb.key, "Content-Type": "application/json" },
        body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: MAX_BYTES }),
        signal: AbortSignal.timeout(15_000),
      });
      res = await put();
    }
    if (!res.ok) throw new Error("Couldn't save the file. Please try again.");
  } else {
    await db()`insert into files (path, content_type, data) values (${path}, ${file.type}, ${bytes})`;
  }
  return path;
}

export async function readUpload(path: string): Promise<{ type: string; data: Buffer } | null> {
  const sb = supabase();
  if (sb) {
    // Time limit so a slow storage service can't leave the image (and the function) hanging.
    const res = await fetch(`${sb.url}/storage/v1/object/${BUCKET}/${path}`, { headers: { Authorization: `Bearer ${sb.key}`, apikey: sb.key }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    return { type: res.headers.get("content-type") ?? "application/octet-stream", data: Buffer.from(await res.arrayBuffer()) };
  }
  const [f] = await db()<{ content_type: string; data: Buffer }[]>`select content_type, data from files where path = ${path}`;
  return f ? { type: f.content_type, data: f.data } : null;
}
