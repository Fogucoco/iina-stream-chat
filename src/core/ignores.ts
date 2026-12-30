// Ported from Chatterino7 (controllers/ignores/IgnoreController.cpp). See THIRD_PARTY.md.
import { compileRule } from "./highlights";
import type { IgnorePhrase } from "./settings";
import type { Special } from "./words";

const MAX_REPLACEMENTS = 128;

interface CompiledIgnore {
  rule: IgnorePhrase;
  regex: RegExp;
}

export interface IgnoreRules {
  isBlocked(text: string): boolean;
  /** Applies replacements and moves the Twitch emotes so that they still match their text. */
  replace(text: string, specials: Special[]): { text: string; specials: Special[] };
}

function expandReplacement(template: string, match: RegExpExecArray): string {
  const groups = match.length - 1;
  return template.replace(/\\([1-9])(\d?)/g, (whole, first: string, second: string) => {
    const two = Number(first + second);
    if (second && two <= groups) return match[two] ?? "";
    return Number(first) <= groups ? (match[Number(first)] ?? "") + second : whole;
  });
}

export function makeIgnoreRules(phrases: IgnorePhrase[]): IgnoreRules {
  const compiled = phrases.flatMap((rule): CompiledIgnore[] => {
    const regex = compileRule(rule, false, "g");
    return regex ? [{ rule, regex }] : [];
  });
  const blocking = compiled.filter(({ rule }) => rule.block);
  const replacing = compiled.filter(({ rule }) => !rule.block);

  return {
    isBlocked: (text) =>
      text !== "" && blocking.some(({ regex }) => {
        regex.lastIndex = 0;
        return regex.test(text);
      }),

    replace(text, specials) {
      for (const { rule, regex } of replacing) {
        regex.lastIndex = 0;
        for (let count = 0; ; count++) {
          const match = regex.exec(text);
          if (!match) break;
          if (count >= MAX_REPLACEMENTS) {
            return { text: "Too many replacements - check your ignores!", specials: [] };
          }
          const start = match.index;
          const end = start + match[0].length;
          const replacement = rule.regex ? expandReplacement(rule.replacement, match) : rule.replacement;
          text = text.slice(0, start) + replacement + text.slice(end);
          const shift = replacement.length - match[0].length;
          specials = specials.flatMap((special) => {
            const specialEnd = special.start + special.length;
            if (specialEnd <= start) return [special];
            if (special.start >= end) return [{ ...special, start: special.start + shift }];
            // Overlaps the replaced text: keep the emote only if its name survived the change.
            const at = text.indexOf(special.name, Math.max(0, start - special.length));
            return at >= 0 && at <= start + replacement.length ? [{ ...special, start: at }] : [];
          });
          regex.lastIndex = start + replacement.length;
          if (match[0].length === 0) regex.lastIndex++;
          if (regex.lastIndex > text.length) break;
        }
      }
      return { text, specials };
    },
  };
}
