import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "./db";

const BUCKET = process.env.SUPABASE_BUCKET ?? "uploads";
const MAX_BYTES = 4 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

function supabase() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url: url.replace(/\/$/, ""), key } : null;
}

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
    const res = await fetch(`${sb.url}/storage/v1/object/${BUCKET}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sb.key}`, apikey: sb.key, "Content-Type": file.type },
      body: bytes,
    });
    if (!res.ok) throw new Error("Couldn't save the file. Please try again.");
  } else {
    await db()`insert into files (path, content_type, data) values (${path}, ${file.type}, ${bytes})`;
  }
  return path;
}

export async function readUpload(path: string): Promise<{ type: string; data: Buffer } | null> {
  const sb = supabase();
  if (sb) {
    const res = await fetch(`${sb.url}/storage/v1/object/${BUCKET}/${path}`, { headers: { Authorization: `Bearer ${sb.key}`, apikey: sb.key } });
    if (!res.ok) return null;
    return { type: res.headers.get("content-type") ?? "application/octet-stream", data: Buffer.from(await res.arrayBuffer()) };
  }
  const [f] = await db()<{ content_type: string; data: Buffer }[]>`select content_type, data from files where path = ${path}`;
  return f ? { type: f.content_type, data: f.data } : null;
}
