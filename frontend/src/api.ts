import type { Job } from "./types";

export async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api" + path, {
    signal,
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ detail: response.statusText }));
    const detail = Array.isArray(error.detail)
      ? error.detail.map((item: { msg: string }) => item.msg).join(" ")
      : error.detail;
    throw new Error(detail || "The calculation could not be completed.");
  }
  if (response.headers.get("content-type")?.includes("application/json"))
    return (await response.json()) as T;
  return (await response.text()) as T;
}

export async function waitForJob<T>(
  path: string,
  job: Job<T>,
  onProgress: (job: Job<T>) => void,
): Promise<T> {
  for (;;) {
    onProgress(job);
    if (job.status === "complete" && job.result) return job.result;
    if (job.status === "failed")
      throw new Error(job.error || "Calculation failed.");
    await new Promise((resolve) => setTimeout(resolve, 450));
    job = await api<Job<T>>(path + "/" + job.id);
  }
}

export function download(name: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const INR = (value: number) =>
  "₹" + Math.round(value).toLocaleString("en-IN");
export const decimal = (value: number | null | undefined, digits = 1) =>
  value == null ? "—" : value.toFixed(digits);

export function downloadCsv(
  name: string,
  samples: Record<string, string | number | null>[],
) {
  const columns = Object.keys(samples[0] ?? {});
  const cell = (value: string | number | null) =>
    typeof value === "string"
      ? '"' + value.replaceAll('"', '""') + '"'
      : String(value ?? "");
  const records = samples.map((row) =>
    columns.map((column) => cell(row[column])).join(","),
  );
  download(
    name,
    "text/csv",
    [columns.join(","), ...records].join("\r\n") + "\r\n",
  );
}
