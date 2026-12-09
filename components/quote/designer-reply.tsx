function inline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*)/g).map((part, i) =>
    i % 2 ? <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong> : part,
  );
}

/** Display only the two formatting conventions the designer uses. All text stays escaped by React. */
export function DesignerReply({ text }: { text: string }) {
  // Some replies put dash-separated, bold-labeled options on a single line.
  // Require more than one such option so a normal dash in prose stays a dash.
  const inlineOption = /[ \t]+(?=-[ \t]+\*\*[^*\n]+\*\*)/g;
  const blocks: { kind: "text" | "list"; lines: string[] }[] = [];
  for (let line of text.split(/\r?\n/).flatMap((line) =>
    [...line.matchAll(inlineOption)].length > 1 ? line.replace(inlineOption, "\n").split("\n") : [line],
  )) {
    line = line.trim();
    const previous = blocks.at(-1);
    if (!line) {
      if (previous?.kind === "text") previous.lines.push("");
      continue;
    }
    const bullet = /^[-*][ \t]+(.+)$/.exec(line);
    const kind = bullet ? "list" : "text";
    const value = bullet?.[1] ?? line;
    if (previous?.kind === kind) previous.lines.push(value);
    else blocks.push({ kind, lines: [value] });
  }
  return <div className="space-y-2">
    {blocks.map((block, i) => block.kind === "list"
      ? <ul key={i} className="list-disc space-y-1 pl-5">{block.lines.map((line, j) => <li key={j}>{inline(line)}</li>)}</ul>
      : <p key={i} className="whitespace-pre-line">{inline(block.lines.join("\n").trimEnd())}</p>)}
  </div>;
}
