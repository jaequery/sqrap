// Input checks shared by the board routes (app/api/boards/**). No database
// access, so it is safe anywhere, but only the routes use it.
import { PLATFORMS } from "./taxonomy.js";

const NAME_MAX = 60; // BOARD_NAME_MAX in lib/db.js and the CHECK in migration 015

// A trimmed board name of 1–60 characters (whitespace runs collapsed), or null.
export function boardName(v) {
  if (typeof v !== "string") return null;
  const name = v.replace(/\s+/g, " ").trim();
  return name && [...name].length <= NAME_MAX ? name : null;
}

const ID = /^[\w-]{1,64}$/;
export const validId = (v) => typeof v === "string" && ID.test(v);

// A like-style target ("site:<id>" or "page:<page id>:<platform>"), or null.
export function boardTarget(v) {
  if (typeof v !== "string") return null;
  const [kind, a, b, ...rest] = v.split(":");
  if (rest.length) return null;
  if (kind === "site" && validId(a) && b === undefined) return v;
  if (kind === "page" && validId(a) && PLATFORMS.some((p) => p.id === b)) return v;
  return null;
}
