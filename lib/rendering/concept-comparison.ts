import type { ConceptVersion } from "./concepts";
import type { EstimateView } from "../estimate/types";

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
    const next: ConceptVersion | undefined = current.sourceId ? byId.get(current.sourceId) : undefined;
    // Edits made in chat with Eve start from a drawing the quote doesn't list; their source names
    // the quote's copy of the photo Eve drew on ("eve:<media id>"). Older rows used the first photo.
    if (!next && current.kind === "edit" && current.sourceId?.startsWith("eve")) {
      const photoId = current.sourceId.startsWith("eve:") ? current.sourceId.slice(4) : null;
      return photos.find((photo) => photo.id === photoId && photo.url) ?? photos.find((photo) => photo.index === 0 && photo.url);
    }
    current = next;
  }
  return undefined;
}
