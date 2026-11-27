import { GET_ALL_INVENTORY } from "./types";

const norm = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** Every display name the app writes for a stock item (GRN lines, issue-note lines, job-ticket inks) */
const sizedLabels = (i: GET_ALL_INVENTORY) => {
  const size = norm(i.size);
  if (!size || size === "n/a") return [];
  const c = i.item_sub_category ?? "";
  const n = i.item_name;
  return [`${c} ${n} ${size}`, `${c} ${n} (${size})`, `${n} ${size}`, `${n} (${size})`, `${n} - ${size}`].map(norm);
};
const plainLabels = (i: GET_ALL_INVENTORY) => [`${i.item_sub_category ?? ""} ${i.item_name}`, i.item_name].map(norm);

/**
 * Find the stock item a line refers to: by item_id when there is one, otherwise by name in any of
 * the formats above, ignoring case and stray spaces. Names that include the size are tried first so
 * the same item in different sizes resolves to the right one.
 */
export function findInventoryItem(
  inventory: GET_ALL_INVENTORY[],
  line: { item_id?: number | string | null; item_name?: string | null }
) {
  if (line.item_id) {
    const byId = inventory.find((i) => String(i.item_id) === String(line.item_id));
    if (byId) return byId;
  }
  const target = norm(line.item_name);
  if (!target) return undefined;
  return (
    inventory.find((i) => sizedLabels(i).includes(target)) ??
    inventory.find((i) => plainLabels(i).includes(target))
  );
}
