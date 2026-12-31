import { createContext, useContext } from "react";
import type { Config, Hit } from "./client";
export type Trial = {
  checks?: Record<string, { tested: number; found: number }>;
  config: Config;
  metrics: Record<string, number>;
  rows: { question: string; answer: string; scores: Record<string, number> }[];
};
export type Item = {
  id: string;
  name: string;
  state: string;
  kind: string;
  error?: string;
  data: {
    sections: Hit[];
    profile: Record<string, string | number>;
    overview?: {
      topics: string[];
      excerpts: {
        page: number;
        heading: string;
        text: string;
        section: number;
      }[];
    };
    recommendation?: string;
    probes?: number;
    dataset?: Example[];
    quality?: string[];
    metadata?: { title: string; author: string; format: string };
    sources?: { id: string; name: string; version: number }[];
    version: number;
    models: string[];
    config: Config;
    examples: Example[];
    trials: Trial[];
    best: number | null;
    held_out?: Trial;
    events: string[];
    stop: string;
    settings: {
      method?: string;
      objective: string;
      trials: number;
      max_ms: number;
    };
    documents: string[];
    elapsed: number;
  };
};
export type Example = {
  category?: string;
  evidence?: string;
  question: string;
  expected: string;
  relevant: string[];
  split: string;
  answerable: boolean;
};
export const projectContext = createContext<{
  base: string;
  items: Item[];
  pipes: Item[];
  docs: Item[];
  config: Config;
  setConfig: (c: Config) => void;
  selection: string[] | null;
  selectDocs: (ids: string[] | null) => void;
  queryVersion: string;
  query: (id: string) => void;
  tab: (s: string) => void;
  act: (f: () => Promise<unknown>, message?: string) => Promise<void>;
  busy: boolean;
  error: string;
  note: string;
  remove: (item: Item) => void;
  space: string;
  refresh: () => void;
} | null>(null);
export function useProject() {
  const context = useContext(projectContext);
  if (!context) throw Error("Project not selected");
  return context;
}
export const title = (item: Item) =>
  item.name + (item.data.version ? " · v" + item.data.version : "");

export function matchesStudy(row: Item, ids: string[]) {
  return (
    row.kind === "run" &&
    !!row.data.recommendation &&
    row.data.settings.method === "autopilot" &&
    row.data.documents.length === ids.length &&
    ids.every((id) => row.data.documents.includes(id))
  );
}
