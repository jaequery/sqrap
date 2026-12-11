import { adminRoute } from "../../../../lib/admin";
import { BOT_DAYS, botStats } from "../../../../lib/bots";

export const dynamic = "force-dynamic";

// Bot and agent hits of the last 30 UTC days per bot and surface, plus keyed vs
// anonymous MCP calls and MCP clients (lib/bots.js).
export const GET = adminRoute(() => botStats({ days: BOT_DAYS }));
