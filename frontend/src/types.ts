export type Item = {
  ingredient: string;
  quantity: string;
  unit: string;
  estimated: boolean;
};
export type Entry = Item & {
  id: string;
  action: string;
  transcript: string;
  timestamp: string;
  source: string;
  target?: string;
  replacement?: string;
};
export type Proposal = {
  id: string;
  action: string;
  ingredient?: string;
  replacement?: string;
  phrase: string;
  original: string;
  timestamp: string;
  quantity?: string;
  unit?: string;
  target?: string;
  summary: string;
  evidence: string[];
  segment_ids: string[];
};
export type State = {
  recording_language?: string;
  reconciliation?: {
    overview?: Partial<Recipe>;
    questions?: string[];
    method: { id: string; text: string; kind: string }[];
    timeline: import("./components/Timeline").Evidence[];
  };
  estimation: import("./components/Quantities").Projection;
  lots: (Item & { id: string })[];
  context: {
    dish: string | null;
    provider: string;
    pending: Proposal[];
    version: number;
  };

  session_id: string;
  complete: boolean;
  ingredients: Item[];
  history: Entry[];
  editable: string[];
  latest: string | null;
  planned: Entry[];
  suggested: Entry[];
  instructions: string[];
  cues: string[];
};
export type Change = {
  original: string;
  ingredient: string;
  quantity: string | null;
  unit: string;
  decision: "accepted" | "edited" | "rejected";
  utensil?: string;
  capacity?: string | null;
};
export type Recipe = State & {
  voice?: number[];
  changes?: Record<number, Change>;
  photos?: Record<string, string>;
  directions?: string[];
  servings?: number;
  explanations?: boolean;
  cuisine?: string;
  prep_time?: string;
  title: string;
  category: string;
  family: string;
  tips: string;
  duration?: string;
  preparation?: string;
  method_notes?: string;
  favorite: boolean;
};
