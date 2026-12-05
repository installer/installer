import { getCollection } from "astro:content";
import type { DocLink } from "../agents";

/** Every docs page in sidebar order, for the files that list them for agents. */
export async function docLinks(): Promise<DocLink[]> {
  const docs = (await getCollection("docs")).sort((a, b) => a.data.order - b.data.order);
  return docs.map((doc) => ({ path: doc.id === "index" ? "/docs" : `/docs/${doc.id}`, title: doc.data.title, description: doc.data.description }));
}
