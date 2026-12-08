import type { Data } from "./data";

export const normalizeConcept = (value: string) =>
  value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");

export function conceptsForCategory(data: Data, category: string): string[] {
  return [
    ...new Set([
      ...data.movements
        .filter(
          (item) => item.type !== "transfer" && item.category === category,
        )
        .map((item) => item.merchant),
      ...(data.recurrents ?? [])
        .filter((item) => item.category === category)
        .map((item) => item.merchant),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "es"));
}

export function categoryForConcept(
  data: Data,
  concept: string,
): string | undefined {
  const key = normalizeConcept(concept);
  return (
    [...data.movements]
      .reverse()
      .find(
        (item) =>
          item.type !== "transfer" && normalizeConcept(item.merchant) === key,
      )?.category ??
    [...(data.recurrents ?? [])]
      .reverse()
      .find((item) => normalizeConcept(item.merchant) === key)?.category
  );
}
