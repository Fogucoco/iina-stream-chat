// Ported from Chatterino7 (providers/seventv/SeventvPaints.cpp). See THIRD_PARTY.md.

export interface Paint {
  /** CSS background-image that shows through the letters of the name. */
  image: string;
  /** CSS filter with the paint's drop shadows, or an empty string. */
  shadow: string;
}

function rgba(color: number): string {
  const value = color >>> 0;
  const alpha = Math.round(((value & 0xff) / 255) * 1000) / 1000;
  return `rgba(${value >>> 24}, ${(value >>> 16) & 0xff}, ${(value >>> 8) & 0xff}, ${alpha})`;
}

export function parsePaint(json: any): Paint | null {
  const kind = String(json?.function ?? "").toLowerCase().replace("_", "-");
  const stops = (json?.stops ?? [])
    .map((stop: any) => `${rgba(Number(stop.color))} ${Number(stop.at) * 100}%`)
    .join(", ");
  const repeat = json?.repeat ? "repeating-" : "";

  let image: string;
  if (kind === "linear-gradient" && stops) {
    image = `${repeat}linear-gradient(${Number(json.angle) || 0}deg, ${stops})`;
  } else if (kind === "radial-gradient" && stops) {
    image = `${repeat}radial-gradient(circle, ${stops})`;
  } else if (kind === "url" && /^https:\/\/[^"\\\s]+$/.test(json.image_url ?? "")) {
    image = `url("${json.image_url}")`;
  } else {
    return null;
  }

  const shadow = (json.shadows ?? [])
    .map((s: any) =>
      `drop-shadow(${Number(s.x_offset)}px ${Number(s.y_offset)}px ${Number(s.radius)}px ${rgba(Number(s.color))})`)
    .join(" ");
  return { image, shadow };
}

/** 7TV name paints by user login, as in Chatterino. */
export class PaintStore {
  private readonly paints = new Map<string, Paint>();
  private readonly users = new Map<string, string>();

  add(json: any): void {
    const paint = parsePaint(json);
    if (paint) this.paints.set(String(json.id), paint);
  }

  assign(paintId: string, login: string): void {
    this.users.set(login, paintId);
  }

  remove(paintId: string, login: string): void {
    if (this.users.get(login) === paintId) this.users.delete(login);
  }

  find(login: string): Paint | undefined {
    return this.paints.get(this.users.get(login) ?? "");
  }

  clear(): void {
    this.paints.clear();
    this.users.clear();
  }
}
