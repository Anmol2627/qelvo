import { createClient } from "@supabase/supabase-js";
export type Config = {
  backend: string;
  metric: string;
  size: number;
  overlap: number;
  k: number;
  alpha: number;
  threshold: number;
  semantic: number;
  budget: number;
  candidates: number;
  output: number;
  temperature: number;
  chunk: string;
  model: string;
  retrieval: string;
  mode: string;
  transform: string;
  rerank: boolean;
  cross_depth: number;
  provider: string;
  llm: string;
  source: string;
  prompt: string;
};
export type Hit = {
  name: string;
  page: number;
  text: string;
  score: number;
  document: string;
  heading: string;
  tokens: number;
  overlap_end: number;
};
export type Result = {
  answer: string;
  query: string;
  latency_ms: number;
  context_tokens: number;
  retrieval_ms: number;
  rerank_ms: number;
  generation_ms?: number;
  sources: Hit[];
  trace: {
    index: number;
    name: string;
    page: number;
    rank: number;
    initial: number;
    score: number;
    selected: boolean;
    cross_score: number | null;
  }[];
  passes: { query: string; strategy: string; best: number }[];
  cost: number | null;
  usage?: { total_tokens?: number };
};
export const settings: {
  demoOnly: boolean;
  url: string;
  key: string;
  google: boolean;
  config: Config;
  upload: number;
} = await fetch("/api/settings").then((r) => r.json());
export const supa = settings.url
  ? createClient(settings.url, settings.key)
  : null;
export async function request(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
  signal?: AbortSignal,
): Promise<Response> {
  const token = (await supa?.auth.getSession())?.data.session?.access_token;
  const form = body instanceof FormData;
  const res = await fetch(path, {
    method,
    signal,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(form ? {} : { "Content-Type": "application/json" }),
    },
    body: form ? body : JSON.stringify(body),
  });
  if (!res.ok)
    throw new Error(
      (await res.json().catch(() => null))?.detail ||
        "Request failed (" + res.status + ")",
    );
  return res;
}
export async function api<T = string>(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const res = await request(path, body, method);
  if (
    res.headers.has("content-disposition") ||
    res.headers.get("content-type")?.includes("zip")
  )
    return (await res.blob()) as T;
  return res.json();
}
export function download(name: string, value: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    value instanceof Blob
      ? value
      : new Blob([
          typeof value === "string" ? value : JSON.stringify(value, null, 2),
        ]),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
