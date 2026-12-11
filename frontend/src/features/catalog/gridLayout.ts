interface GridLayout {
  columns: number;
  cardWidth: number;
  rowHeight: number;
}

/** Height of the text block under each card image (name + project/status line). */
const CARD_TEXT_HEIGHT = 76;

/**
 * Columns and row height for a container width: 2 columns on phones, 3–4 on tablets,
 * 5–7 on desktop, so a 1366×768 laptop shows 10+ assets at once. Tiles touch and are
 * divided by hairlines, so there is no gap.
 */
export function gridLayout(containerWidth: number): GridLayout {
  const minCard = containerWidth < 640 ? 150 : containerWidth < 1024 ? 180 : 190;
  const columns = Math.max(2, Math.min(7, Math.floor(containerWidth / minCard)));
  const cardWidth = Math.floor(containerWidth / columns);
  return { columns, cardWidth, rowHeight: cardWidth + CARD_TEXT_HEIGHT };
}
