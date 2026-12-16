/** Répartition du fret d'une commande fournisseur entre ses lignes (prix de revient). */
export type FreightMode = "VALUE" | "WEIGHT" | "VOLUME";
export type FreightLine = { quantity: number; unitPrice: number; packWeightKg?: number | null; packVolumeM3?: number | null };

export const FREIGHT_MODE_LABEL: Record<FreightMode, string> = { VALUE: "Valeur", WEIGHT: "Poids", VOLUME: "Volume" };

/** Base de répartition d'une ligne : montant d'achat, poids total ou volume total (0 si la donnée manque). */
export function freightBasis(mode: FreightMode, line: FreightLine): number {
  const per = mode === "VALUE" ? line.unitPrice : mode === "WEIGHT" ? (line.packWeightKg ?? 0) : (line.packVolumeM3 ?? 0);
  const basis = line.quantity * per;
  return Number.isFinite(basis) && basis > 0 ? basis : 0;
}

/** Parts de fret par ligne, en francs entiers : leur somme égale le fret, le reste d'arrondi va sur la ligne la plus forte. */
export function allocateFreight(freight: number, mode: FreightMode, lines: FreightLine[]): number[] {
  const bases = lines.map((l) => freightBasis(mode, l));
  const sum = bases.reduce((a, b) => a + b, 0);
  if (!(freight > 0) || sum <= 0) return lines.map(() => 0);
  const shares = bases.map((b) => Math.floor((freight * b) / sum));
  const top = bases.indexOf(Math.max(...bases));
  shares[top] += freight - shares.reduce((a, b) => a + b, 0);
  return shares;
}

/** Prix de revient d'un colis : prix d'achat + part de fret ramenée au colis. */
export function landedUnitPrice(unitPrice: number, share: number, quantity: number): number {
  return quantity > 0 ? Math.round(unitPrice + share / quantity) : unitPrice;
}
