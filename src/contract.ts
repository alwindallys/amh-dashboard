// Copy of RemoteContext from amh src/modules/microfrontends/contract.ts (contract version 1). Keep in sync with amh.
// A menu on a breadcrumb lists the application's pages in amh's sidebar; `edit` adds "New page".
type MenuPage = { label: string; route: string; current?: boolean };
export type PageMenu = {
  // One level of subpages, at most 20
  pages: (MenuPage & { subpages?: MenuPage[] })[];
  // amh ignores `rename`
  edit?: { add(): void; rename?(name: string): void };
};
export type Breadcrumb = { label: string; route: string; menu?: PageMenu };
export type SearchPage = { label: string; route: string; parents?: string[] };
export type RemoteContext = Readonly<{
  applicationId: string;
  basePath: string;
  route: string;
  // Informational only: the dashboard's own server must sign people in and authorize requests.
  authentication: Readonly<{ subject: string; issuer: string; displayName: string }>;
  signal: AbortSignal;
  navigate(route: string, options?: { replace?: boolean }): void;
  platform(destination: "home" | "account" | "security"): void;
  breadcrumbs(items: Breadcrumb[]): void;
  header: ShadowRoot | null;
  searchPages(items: SearchPage[]): void;
  beforeLeave(check: (() => boolean | Promise<boolean>) | null): void;
  failure(reason: "unavailable" | "denied" | "session-expired"): void;
}>;
