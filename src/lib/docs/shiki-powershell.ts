import type { AstroUserConfig } from "astro";

type Transformer = NonNullable<NonNullable<NonNullable<AstroUserConfig["markdown"]>["shikiConfig"]>["transformers"]>[number];
type Line = Parameters<NonNullable<Transformer["tokens"]>>[0][number];
type Style = Record<string, string>;

// Colors of github-light and github-dark, the themes in astro.config.ts, for
// the token kinds the shell grammar uses in the same commands.
const stringStyle: Style = { "--shiki-light": "#032F62", "--shiki-dark": "#9ECBFF" };
const commandStyle: Style = { "--shiki-light": "#6F42C1", "--shiki-dark": "#B392F0" };

const bareUrl = /https?:\/\/[^\s'"|;]+/g;
const command = /(?<=^|[|;]\s*)[A-Za-z][\w-]*/g;

const powershellLangs = new Set(["powershell", "ps", "ps1", "pwsh"]);
const markdownLangs = new Set(["markdown", "md", "mdx"]);
const fence = /^\s*(`{3,}|~{3,})\s*([\w-]*)/;

/**
 * Colors PowerShell one-liners like the shell ones next to them. The
 * PowerShell grammar reads the slashes of an unquoted URL as division
 * operators and leaves commands like `irm` and `iex` uncolored, so this
 * recolors bare URLs as strings and the first word of each pipeline stage as
 * a command. It covers PowerShell blocks and the PowerShell fences inside
 * Markdown blocks.
 */
export const powershellCommands: Transformer = {
  name: "instl:powershell-commands",
  tokens(lines) {
    const lang = this.options.lang;
    if (powershellLangs.has(lang)) return lines.map(recolor);
    if (!markdownLangs.has(lang)) return;

    let open: string | undefined;
    return lines.map((tokens) => {
      const match = fence.exec(tokens.map((t) => t.content).join(""));
      if (open === undefined) {
        if (match?.[1] && powershellLangs.has(match[2]?.toLowerCase() ?? "")) open = match[1];
        return tokens;
      }
      if (match?.[1]?.startsWith(open) && !match[2]) {
        open = undefined;
        return tokens;
      }
      return recolor(tokens);
    });
  },
};

function recolor(tokens: Line): Line {
  const text = tokens.map((t) => t.content).join("");
  const styles: (Style | undefined)[] = tokens.flatMap((t) => [...t.content].map(() => t.htmlStyle as Style | undefined));
  const offset = tokens[0]?.offset ?? 0;

  for (const [pattern, style] of [
    [bareUrl, stringStyle],
    [command, commandStyle],
  ] as const) {
    for (const match of text.matchAll(pattern)) {
      styles.fill(style, match.index, match.index + match[0].length);
    }
  }

  const merged: Line = [];
  for (let i = 0; i < text.length; i++) {
    const last = merged.at(-1);
    if (last && last.htmlStyle === styles[i]) last.content += text[i];
    else merged.push({ content: text[i] ?? "", offset: offset + i, htmlStyle: styles[i] });
  }
  return merged;
}
