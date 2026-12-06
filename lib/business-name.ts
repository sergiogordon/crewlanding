/** Customer-facing business name: seed data once carried a "(demo)" suffix; it never shows to visitors. */
export const displayBusinessName = (name: string) => name.replace(/\s*\(demo\)\s*/gi, " ").replace(/\s+/g, " ").trim();
