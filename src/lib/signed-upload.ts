/**
 * Browser upload of one file to a Supabase Storage signed upload URL, with progress. Uses XHR
 * because fetch() cannot report upload progress. The signed token authorises exactly one object
 * path; the publishable key only identifies the project.
 */
export function putSignedUpload(opts: {
  supabaseUrl: string;
  publishableKey: string;
  bucket: string;
  path: string;
  token: string;
  file: Blob;
  contentType: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const base = opts.supabaseUrl.replace(/\/+$/, "");
  const objectPath = opts.path.split("/").map(encodeURIComponent).join("/");
  const url = `${base}/storage/v1/object/upload/sign/${opts.bucket}/${objectPath}?token=${encodeURIComponent(opts.token)}`;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("apikey", opts.publishableKey);
    xhr.setRequestHeader("content-type", opts.contentType);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) opts.onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(storageErrorMessage(xhr)));
    };
    xhr.onerror = () => reject(new Error("Network error during upload. Check your connection and retry."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));
    opts.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(opts.file);
  });
}

function storageErrorMessage(xhr: XMLHttpRequest): string {
  if (xhr.status === 413) return "The file is larger than Storage accepts.";
  try {
    const body = JSON.parse(xhr.responseText) as { message?: string; error?: string };
    return body.message ?? body.error ?? `Upload failed (HTTP ${xhr.status}).`;
  } catch {
    return `Upload failed (HTTP ${xhr.status}).`;
  }
}
