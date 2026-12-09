export const CONCIERGE_TOKEN_ISSUER = "crewlanding-design-studio";
export const CONCIERGE_TOKEN_AUDIENCE = "designer-concierge";
export const CONCIERGE_TOKEN_TTL_SECONDS = 15 * 60;

/**
 * Eve popup (components/eve/eve-popup.tsx). Its token carries two signed claims that the agent
 * reads from session auth: `surface` turns on the action tools (agent/lib/popup.ts) and `tenant`
 * pins every action to the business whose site minted it. The browser can't change either.
 */
export const EVE_POPUP_SURFACE = "eve-popup";
/** The storefronts the popup runs on. Demo tenants only: they accept a quote without contact details. */
export const EVE_POPUP_TENANTS: readonly string[] = ["t_demo_brazos"];
