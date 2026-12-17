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
export type State = {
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
  title: string;
  category: string;
  family: string;
  tips: string;
  favorite: boolean;
};
