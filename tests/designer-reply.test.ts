import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DesignerReply } from "../components/quote/designer-reply";

const render = (text: string) => renderToStaticMarkup(createElement(DesignerReply, { text }));

test("designer reply renders bold plant suggestions in a list instead of showing Markdown", () => {
  const html = render("Try these:\n- **Perennials** for color.\n- **Compact shrubs** for structure.\n\nHow much sun does the bed get?");
  assert.match(html, /<ul[^>]*><li><strong[^>]*>Perennials<\/strong> for color\.<\/li>/);
  assert.match(html, /<\/ul><p[^>]*>How much sun does the bed get\?<\/p>/);
  assert.doesNotMatch(html, /\*\*/);
});

test("designer reply unflattens multiple inline plant bullets without changing dashes in normal prose", () => {
  const html = render("Low maintenance - that is the goal. Try these: - **Perennials** for color. - **Compact shrubs** for structure.");
  assert.match(html, /Low maintenance - that is the goal\. Try these:/);
  assert.equal((html.match(/<li>/g) ?? []).length, 2);
});

test("designer reply displays HTML and links as text, not as interactive markup", () => {
  const html = render('**<span>Plants</span>** [example](https://example.com)');
  assert.match(html, /&lt;span&gt;Plants&lt;\/span&gt;/);
  assert.doesNotMatch(html, /<span>|<a\b/);
});
