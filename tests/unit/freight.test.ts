import { describe, expect, it } from "vitest";
import { allocateFreight, freightBasis, landedUnitPrice } from "@/lib/freight";

const a = { quantity: 10, unitPrice: 6000, packWeightKg: 5, packVolumeM3: 0.02 }; // 60 000 F, 50 kg, 0,2 m³
const b = { quantity: 4, unitPrice: 10000, packWeightKg: 37.5, packVolumeM3: 0.2 }; // 40 000 F, 150 kg, 0,8 m³

describe("répartition du fret", () => {
  it("à la valeur : au prorata du montant d'achat", () => {
    expect(allocateFreight(20000, "VALUE", [a, b])).toEqual([12000, 8000]);
  });
  it("au poids : au prorata du poids total de la ligne", () => {
    expect(allocateFreight(20000, "WEIGHT", [a, b])).toEqual([5000, 15000]);
  });
  it("au volume : au prorata du volume total de la ligne", () => {
    expect(allocateFreight(20000, "VOLUME", [a, b])).toEqual([4000, 16000]);
  });
  it("le reste d'arrondi va sur la ligne la plus forte : la somme égale le fret", () => {
    const l = { quantity: 1, unitPrice: 100 };
    expect(allocateFreight(100, "VALUE", [l, l, l])).toEqual([34, 33, 33]);
    const shares = allocateFreight(9999, "VALUE", [a, b, { quantity: 3, unitPrice: 777 }]);
    expect(shares.reduce((x, y) => x + y, 0)).toBe(9999);
    expect(shares[0]).toBeGreaterThan(shares[1]);
  });
  it("fret nul ou bases nulles : aucune part, sans division par zéro", () => {
    expect(allocateFreight(0, "VALUE", [a, b])).toEqual([0, 0]);
    expect(allocateFreight(5000, "VALUE", [{ quantity: 2, unitPrice: 0 }])).toEqual([0]);
    expect(allocateFreight(5000, "WEIGHT", [{ quantity: 2, unitPrice: 100 }])).toEqual([0]);
    expect(allocateFreight(5000, "VALUE", [])).toEqual([]);
  });
  it("base d'une ligne : 0 quand le poids ou le volume manque", () => {
    expect(freightBasis("VALUE", a)).toBe(60000);
    expect(freightBasis("WEIGHT", a)).toBe(50);
    expect(freightBasis("VOLUME", { quantity: 3, unitPrice: 100, packVolumeM3: null })).toBe(0);
  });
  it("prix de revient d'un colis : prix d'achat + part de fret par colis", () => {
    expect(landedUnitPrice(6000, 12000, 10)).toBe(7200);
    expect(landedUnitPrice(6000, 0, 10)).toBe(6000);
    expect(landedUnitPrice(6000, 100, 0)).toBe(6000);
  });
});
