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
export type Recipe = State & {
  explanations?: boolean;
  title: string;
  category: string;
  family: string;
  tips: string;
  favorite: boolean;
};
