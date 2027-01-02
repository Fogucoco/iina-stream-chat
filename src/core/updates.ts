import { ghRepo, ghVersion } from "../../Info.json";

/** The file in which IINA itself looks for updates of a plugin, so both always agree. */
export const UPDATE_URL = `https://raw.githubusercontent.com/${ghRepo}/main/Info.json`;

const DAY_MS = 24 * 60 * 60 * 1000;

/** What is remembered about newer versions of the plugin. */
export interface UpdateState {
  /** The time of the last answer, in milliseconds. */
  checkedAt: number;
  /** The newest version: the number that IINA compares, and the name. */
  latest: number;
  version: string;
  /** The newest version whose notice the user has closed. */
  hidden: number;
}

export function parseUpdateState(json: unknown): UpdateState {
  let saved: any;
  try {
    saved = JSON.parse(String(json));
  } catch {
    saved = null;
  }
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
  return {
    checkedAt: number(saved?.checkedAt),
    latest: number(saved?.latest),
    version: typeof saved?.version === "string" ? saved.version : "",
    hidden: number(saved?.hidden),
  };
}

/** Once a day, and also if the clock has been set back. */
export const isCheckDue = ({ checkedAt }: UpdateState, now: number): boolean => now < checkedAt || now - checkedAt >= DAY_MS;

/** Reads the Info.json of the newest version. Null if it is not one. */
export function readLatest(info: any): Pick<UpdateState, "latest" | "version"> | null {
  if (!Number.isInteger(info?.ghVersion) || typeof info.version !== "string" || !/^[\w.-]{1,20}$/.test(info.version)) return null;
  return { latest: info.ghVersion, version: info.version };
}

/** The name of a newer version that the user should hear about, or null. */
export const newVersion = ({ latest, version, hidden }: UpdateState, current: number = ghVersion): string | null =>
  latest > current && latest > hidden ? version : null;
