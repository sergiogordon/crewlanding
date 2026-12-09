import { initBotId } from "botid/client/core";

// BotID runs an invisible challenge in the browser and attaches proof to these
// requests; app/api/quote/route.ts verifies it with checkBotId().
initBotId({
  protect: [
    { path: "/api/quote", method: "POST" },
    { path: "/api/quote/upload", method: "POST" },
    { path: "/api/concierge/token", method: "POST" },
    { path: "/api/concierge/render", method: "POST" },
    { path: "/api/eve/concept", method: "POST" },
    { path: "/api/eve/concept/attach", method: "POST" },
    { path: "/api/estimate/*/revisions", method: "POST" },
  ],
});
