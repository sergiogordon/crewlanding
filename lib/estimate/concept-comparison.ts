import type { ConceptVersion } from "./concepts";
import type { EstimateView } from "./types";

export function originalPhotoForConcept(
  version: ConceptVersion,
  versions: ConceptVersion[],
  { photos, renders }: Pick<EstimateView, "photos" | "renders">,
) {
  const byId = new Map(versions.map((item) => [item.id, item]));
  const seen = new Set<string>();
  let current: ConceptVersion | undefined = version;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.kind === "initial") {
      const { id } = current;
      const index = renders.find((render) => render.id === id)?.index;
      return photos.find((photo) => photo.index === index && photo.url);
    }
    // Legacy design revisions used the first photo, not another rendering.
    if (current.kind === "earlier") return photos.find((photo) => photo.index === 0 && photo.url);
    current = current.sourceId ? byId.get(current.sourceId) : undefined;
  }
  return undefined;
}
