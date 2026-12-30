/**
 * IINA pastes main-to-page payloads into a JavaScript template literal without escaping them,
 * so a backtick or "${" in the data would run as code. Percent-encoding removes both.
 */
export interface Packed {
  packed: string;
}

export function pack(value: unknown): Packed {
  return { packed: encodeURIComponent(JSON.stringify(value)) };
}

export function unpack<T>(message: Packed): T {
  return JSON.parse(decodeURIComponent(message.packed)) as T;
}
