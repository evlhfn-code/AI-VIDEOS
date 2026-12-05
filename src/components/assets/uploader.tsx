"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { CircleCheck, CircleX, LoaderCircle, RotateCcw, Upload, X } from "lucide-react";
import { finalizeUploadAction, prepareUploadAction } from "@/app/(studio)/assets/actions";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/feedback";
import { Label, Select } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { putSignedUpload } from "@/lib/signed-upload";
import { ASSET_ROLE_LABELS, UPLOAD_ROLES } from "@/shared/domain";
import { getPublicEnv } from "@/shared/env.public";
import { formatBytes } from "@/shared/format";
import { ASSET_BUCKET, MAX_UPLOAD_BYTES, inferMime, isAllowedMime } from "@/shared/storage";

type UploadRole = (typeof UPLOAD_ROLES)[number];
type Status = "waiting" | "preparing" | "uploading" | "registering" | "done" | "error";

interface Item {
  id: string;
  file: File;
  mime: string;
  status: Status;
  progress: number;
  message?: string;
  assetId?: string;
  retryable: boolean;
  settings: { projectId: string | null; role: UploadRole };
}

const ACCEPT =
  "image/png,image/jpeg,image/webp,image/gif,image/avif,video/*,audio/*,application/pdf,text/plain,text/markdown,application/json,.md,.vtt,.srt";
const CONCURRENCY = 3;

const STATUS_TEXT: Record<Status, string> = {
  waiting: "Waiting",
  preparing: "Preparing",
  uploading: "Uploading",
  registering: "Registering",
  done: "Uploaded",
  error: "Failed",
};

function titleFromFilename(name: string): string {
  const base = name.replace(/\.[A-Za-z0-9]{1,10}$/, "").trim();
  return (base || name).slice(0, 200);
}

function validate(file: File, mime: string): string | undefined {
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return `Files are limited to ${formatBytes(MAX_UPLOAD_BYTES)}.`;
  if (!isAllowedMime(mime)) return "This file type is not supported. Use images, video, audio, PDF or text files.";
  return undefined;
}

/**
 * Drag-and-drop uploader. Bytes go from the browser straight to Storage on a signed URL (so large
 * video never passes through the web server); the server registers each file afterwards and
 * queues media analysis.
 */
export function Uploader({
  projects,
  defaultProjectId,
}: {
  projects: { id: string; title: string }[];
  defaultProjectId: string | null;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [projectId, setProjectId] = useState(defaultProjectId ?? "");
  const [role, setRole] = useState<UploadRole>("upload");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);

  const update = (id: string, patch: Partial<Item>) =>
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  async function processItem(item: Item) {
    const { projectId: itemProject, role: itemRole } = item.settings;
    update(item.id, { status: "preparing", progress: 0, message: undefined });
    const intent = await prepareUploadAction({
      filename: item.file.name,
      mimeType: item.mime,
      sizeBytes: item.file.size,
      projectId: itemProject,
      role: itemRole,
    });
    if (!intent.ok) return update(item.id, { status: "error", message: intent.message, retryable: true });

    update(item.id, { status: "uploading" });
    try {
      const env = getPublicEnv();
      await putSignedUpload({
        supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
        publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        bucket: ASSET_BUCKET,
        path: intent.path,
        token: intent.token,
        file: item.file,
        contentType: item.mime,
        onProgress: (progress) => update(item.id, { progress }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      return update(item.id, { status: "error", message, retryable: true });
    }

    update(item.id, { status: "registering", progress: 1 });
    const result = await finalizeUploadAction({
      assetId: intent.assetId,
      path: intent.path,
      title: titleFromFilename(item.file.name),
      mimeType: item.mime,
      projectId: itemProject,
      role: itemRole,
    });
    if (!result.ok) return update(item.id, { status: "error", message: result.message, retryable: true });
    update(item.id, {
      status: "done",
      assetId: result.assetId,
      message: result.analysisQueued ? undefined : "Saved, but analysis could not be queued: retry it from the asset page.",
    });
  }

  async function run(batch: Item[]) {
    const queue = [...batch];
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
        for (let item = queue.shift(); item; item = queue.shift()) {
          try {
            await processItem(item);
          } catch {
            // A Server Action call can reject on a dropped connection; keep the rest of the batch going.
            update(item.id, { status: "error", message: "The connection dropped. Retry this file.", retryable: true });
          }
        }
      }),
    );
  }

  function addFiles(files: Iterable<File>) {
    const settings = { projectId: projectId || null, role };
    const added: Item[] = Array.from(files, (file) => {
      const mime = inferMime(file.name, file.type);
      const problem = validate(file, mime);
      nextId.current += 1;
      return {
        id: `upload-${nextId.current}`,
        file,
        mime,
        status: problem ? "error" : "waiting",
        progress: 0,
        message: problem,
        retryable: false,
        settings,
      };
    });
    if (added.length === 0) return;
    setItems((prev) => [...added, ...prev]);
    void run(added.filter((i) => i.status === "waiting"));
  }

  const busy = items.some((i) => i.status !== "done" && i.status !== "error");
  const finished = items.filter((i) => i.status === "done" || i.status === "error").length;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="upload-project">Project</Label>
            <Select id="upload-project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">Unsorted (no project)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="upload-role">Use as</Label>
            <Select id="upload-role" value={role} onChange={(e) => setRole(e.target.value as UploadRole)}>
              {UPLOAD_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r === "upload" ? "General upload" : ASSET_ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-10 text-center transition-colors duration-200",
            dragging ? "border-ember-500/70 bg-ember-950/40" : "border-line-strong bg-ink-950/40",
          )}
        >
          <span className="grid size-10 place-items-center rounded-full bg-ink-800 text-ember-400 ring-1 ring-line-strong">
            <Upload aria-hidden className="size-4" />
          </span>
          <div>
            <p className="text-sm text-fg">Drop files here, or choose them</p>
            <p className="mt-1 text-xs text-fg-subtle">
              Images, video, audio, PDF and text, up to {formatBytes(MAX_UPLOAD_BYTES)} each.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
            Choose files
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose files to upload"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {items.length > 0 ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-fg-subtle">
              <span aria-live="polite">{busy ? "Uploading…" : `${finished} finished`}</span>
              {!busy ? (
                <button
                  type="button"
                  className="hover:text-fg"
                  onClick={() => setItems((prev) => prev.filter((i) => i.status !== "done" && i.status !== "error"))}
                >
                  Clear list
                </button>
              ) : null}
            </div>
            <ul className="flex flex-col gap-2">
              <AnimatePresence initial={false}>
                {items.map((item) => (
                  <motion.li
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                    className="rounded-md border border-line bg-ink-850/70 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <StatusIcon status={item.status} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-fg">{item.file.name}</p>
                        <p className="text-xs text-fg-subtle">
                          {formatBytes(item.file.size)} · {STATUS_TEXT[item.status]}
                          {item.status === "uploading" ? ` ${Math.round(item.progress * 100)}%` : ""}
                        </p>
                      </div>
                      {item.status === "done" && item.assetId ? (
                        <Link href={`/assets/${item.assetId}`} className="text-xs text-ember-400 hover:underline">
                          Open
                        </Link>
                      ) : null}
                      {item.status === "error" && item.retryable ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            update(item.id, { status: "waiting", message: undefined });
                            void run([{ ...item, status: "waiting" }]);
                          }}
                        >
                          <RotateCcw aria-hidden />
                          Retry
                        </Button>
                      ) : null}
                      {item.status === "error" || item.status === "done" ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Remove ${item.file.name} from the list`}
                          className="size-7"
                          onClick={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
                        >
                          <X aria-hidden />
                        </Button>
                      ) : null}
                    </div>
                    {item.status === "uploading" || item.status === "registering" || item.status === "preparing" ? (
                      <ProgressBar value={item.progress} tone="arc" className="mt-2" label={`Uploading ${item.file.name}`} />
                    ) : null}
                    {item.message ? (
                      <p role={item.status === "error" ? "alert" : "status"} className={cn("mt-1.5 text-xs", item.status === "error" ? "text-danger" : "text-warning")}>
                        {item.message}
                      </p>
                    ) : null}
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </div>
        ) : null}
      </div>
    </MotionConfig>
  );
}

function StatusIcon({ status }: { status: Status }) {
  if (status === "done") return <CircleCheck aria-hidden className="size-4 shrink-0 text-success" />;
  if (status === "error") return <CircleX aria-hidden className="size-4 shrink-0 text-danger" />;
  return <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin text-arc-400" />;
}
