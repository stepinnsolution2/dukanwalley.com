// Some imported descriptions carry HTML that was escaped at the source (&lt;p&gt;…), so it
// survived the importer and shows as literal tags. This turns any HTML left in a description into
// the plain text / Markdown the product page expects. Text without tags is returned unchanged.

const ENTITIES: Record<string, string> = {
  nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">",
  rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "–", mdash: "—", hellip: "…", bull: "•",
};

function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : " ";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const TAG = /<\/?(p|br|div|span|strong|b|em|i|u|h[1-6]|ul|ol|li|table|thead|tbody|tr|td|th|a|img|font|center|hr|sup|sub|small)\b[^>]*>/i;

export function hasStrayHtml(text: string) {
  return TAG.test(text) || /&lt;\/?(p|br|div|span|strong|li)\b/i.test(text);
}

/** HTML in a description → Markdown-ish text: paragraphs and line breaks kept, bold kept, lists as bullets. */
export function stripStrayHtml(text: string | null): string | null {
  if (!text || !hasStrayHtml(text)) return text;
  let s = text.replace(/&lt;/gi, "<").replace(/&gt;/gi, ">"); // escaped tags first
  s = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<\s*li[^>]*>/gi, "\n- ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/(p|div|h[1-6]|tr|ul|ol|table)\s*>/gi, "\n\n")
    .replace(/<\s*h[1-6][^>]*>/gi, "\n\n### ")
    .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, ": ")
    .replace(/<\s*(strong|b)\b[^>]*>\s*/gi, "**")
    .replace(/\s*<\s*\/(strong|b)\s*>/gi, "**")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .map((l) => (l === "****" || l === "-" || l === "###" || l === "### ****" ? "" : l))
    .join("\n")
    .replace(/\*\*\s*\*\*/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
