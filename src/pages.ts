// amh's `./Pages` module: the search list, without opening Dashboard
import { savedPages, searchList } from "./app/pageList";

export default function listPages() {
  let raw: string | null = null;
  // The same key as KEY.pages in app/pages.ts
  try { raw = localStorage.getItem("amh-dashboard:pages"); } catch { /* private mode: the templates only */ }
  return searchList(savedPages(raw));
}
