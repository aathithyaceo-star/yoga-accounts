"use client";

import { createContext, useActionState, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/app/actions";
import { SheetClose, useToast } from "./fx";
import { useSlowWatch } from "./diag";
import { useContext } from "react";
import { useRouter } from "next/navigation";

type Action = (prev: ActionState, f: FormData) => Promise<ActionState>;

/** Lets a photo field hold the Save button while it is still shrinking the photo. */
const FormBusy = createContext<{ busy: boolean; setBusy: (key: string, on: boolean) => void }>({ busy: false, setBusy: () => {} });

const MAX_UPLOAD = 4 * 1024 * 1024; // same limit as the server

/** A form that shows the server's error or success message and can clear itself after saving. */
export function ActionForm({ action, children, className = "space-y-3", reset = true, onDone }: { action: Action; children: ReactNode; className?: string; reset?: boolean; onDone?: (s: NonNullable<ActionState>) => void }) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const closeSheet = useContext(SheetClose);
  const router = useRouter();
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      if (reset) ref.current?.reset();
      if (state.message) toast(state.message);
      if (onDone) onDone(state); else if (closeSheet) { closeSheet(); router.refresh(); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const [busyKeys, setBusyKeys] = useState<string[]>([]);
  const setBusy = useCallback((key: string, on: boolean) => setBusyKeys((k) => (on ? [...k.filter((x) => x !== key), key] : k.filter((x) => x !== key))), []);
  return (
    <FormBusy.Provider value={{ busy: busyKeys.length > 0, setBusy }}>
      <form ref={ref} action={formAction} className={className} onSubmit={(e) => { if (busyKeys.length) e.preventDefault(); }}>
        {children}
        {state?.error && <p className="animate-rise rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      </form>
    </FormBusy.Provider>
  );
}

export function Submit({ children, className = "", variant = "primary", name, value }: { children: ReactNode; className?: string; variant?: "primary" | "plain" | "danger"; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  const { busy } = useContext(FormBusy);
  useSlowWatch(pending, "slow-save", typeof children === "string" ? children : undefined);
  const styles = { primary: "bg-gradient-to-b from-saffron-500 to-saffron-600 text-white shadow-sm hover:from-saffron-600 hover:to-saffron-700", plain: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50", danger: "border border-red-300 bg-white text-red-700 hover:bg-red-50" };
  return (
    <button type="submit" name={name} value={value} disabled={pending || busy} className={`press rounded-2xl px-4 py-3 text-sm font-semibold disabled:opacity-60 ${styles[variant]} ${className}`}>
      {pending ? "Please wait…" : busy ? "Preparing photo…" : children}
    </button>
  );
}

/** Photo drop zone: shows a preview and shrinks photos in the browser (max 1600px JPEG) so uploads are quick. */
export function PhotoInput({ name, label, hint }: { name: string; label: string; hint?: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const { setBusy } = useContext(FormBusy);
  // Free the preview image's memory when it is replaced or the form closes.
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    setError("");
    if (!file) { setPreview(null); setFileName(""); return; }
    setFileName(file.name);
    if (file.type.startsWith("image/")) setPreview(URL.createObjectURL(file)); else setPreview(null);
    if (file.type.startsWith("image/") && file.size >= 400_000) {
      // Until the smaller copy is ready, Save waits; otherwise the full-size photo was sent and the upload
      // could take very long on mobile data, or fail for being too big.
      setBusy(name, true);
      try {
        const bmp = await createImageBitmap(file);
        const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bmp.width * scale);
        canvas.height = Math.round(bmp.height * scale);
        canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
        bmp.close();
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.75));
        canvas.width = canvas.height = 0; // release the canvas memory now (matters on iPhone)
        if (blob) {
          const dt = new DataTransfer();
          dt.items.add(new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
          input.files = dt.files;
        }
      } catch { /* keep the original file */ } finally {
        setBusy(name, false);
      }
    }
    const final = input.files?.[0];
    if (final && final.size > MAX_UPLOAD) {
      input.value = "";
      setPreview(null); setFileName("");
      setError("That file is too big (over 4 MB). Please take a screenshot or pick a smaller file.");
    }
  }
  return (
    <label className="press block cursor-pointer">
      <span className="mb-1 block text-sm font-medium text-stone-700">{label}</span>
      <span className={`flex items-center gap-3 rounded-2xl border-2 border-dashed p-3 transition ${preview || fileName ? "border-peacock-600/40 bg-peacock-50" : "border-stone-300 bg-white"}`}>
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="h-16 w-12 rounded-lg object-cover shadow" />
        ) : (
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-saffron-50 text-saffron-600">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" /></svg>
          </span>
        )}
        <span className="min-w-0 flex-1 text-sm">
          <span className="block truncate font-medium text-stone-800">{fileName || "Tap to add a photo"}</span>
          <span className="block text-xs text-stone-500">{fileName ? "Tap to change" : hint ?? "Camera, gallery or PDF"}</span>
        </span>
      </span>
      <input type="file" name={name} accept="image/*,application/pdf" onChange={onChange} className="sr-only" />
      {error && <span className="mt-1 block text-xs text-red-700">{error}</span>}
    </label>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  return (
    <button type="button" onClick={(e) => { navigator.clipboard?.writeText(text); const b = e.currentTarget; b.textContent = "Copied"; setTimeout(() => (b.textContent = label), 1500); }}
      className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700">
      {label}
    </button>
  );
}

export function ConfirmButton({ children, message, className = "", name, value }: { children: ReactNode; message: string; className?: string; name?: string; value?: string }) {
  return (
    <button type="submit" name={name} value={value} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }} className={className}>
      {children}
    </button>
  );
}
