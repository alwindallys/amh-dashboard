import { createContext, useContext } from "react";

// Radix portals to document.body, which is outside the app's shadow root and loses every style. Application provides an element inside the root instead.
export const PortalContainer = createContext<HTMLElement | null>(null);
export const usePortalContainer = () => useContext(PortalContainer);
