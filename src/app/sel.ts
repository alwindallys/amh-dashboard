import { createContext } from "react";

// The filter bar's picks (key to chosen options), shared with the panels that can use them
export type Sel = Record<string, string[]>;
export const SelCtx = createContext<Sel>({});
