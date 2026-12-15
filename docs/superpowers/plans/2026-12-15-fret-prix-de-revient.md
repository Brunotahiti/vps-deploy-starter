# Fret dans le prix de revient — plan de développement

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** le coût d'un ingrédient à la réception inclut sa part du fret de la commande, répartie à la valeur, au poids ou au volume.

**Architecture:** une fonction pure répartit le fret entre les lignes ; le service du stock l'utilise à l'affichage et à la réception ; l'écran des commandes l'utilise pour l'aperçu en direct. Deux colonnes sur la commande (fret, mode), deux sur l'article fournisseur (poids, volume).

**Tech Stack:** Next.js 16, Prisma 7 (PostgreSQL), Zod, Vitest, React Query.

**Spec:** `docs/superpowers/specs/2026-12-15-fret-prix-de-revient-design.md`

## Global Constraints

- Une commande à fret nul donne exactement le même coût qu'aujourd'hui.
- Le prix fournisseur mémorisé (`lastPrice`, `avgPrice`) reste hors fret.
- `PurchaseOrder.total` reste le total marchandise.
- Montants en F CFP entiers ; poids en kg, volume en m³.
- Textes de l'interface en français.

## Review Focus

- Fret saisi alors que toutes les bases valent zéro (prix nuls) : aucune part, pas de division par zéro.
- Mode Poids avec un article sans poids : refus `FREIGHT_BASIS_MISSING` qui nomme l'article.
- Réception en plusieurs fois : la somme des parts de fret appliquées égale le fret.
- Modification du fret après un début de réception : refusée.
- Arrondis : la somme des parts égale toujours le fret.

---

### Task 1 : répartition du fret (fonction pure)

**Files:** Create `src/lib/freight.ts` · Test `tests/unit/freight.test.ts`

**Interfaces — Produces:**
- `type FreightMode = "VALUE" | "WEIGHT" | "VOLUME"`
- `type FreightLine = { quantity: number; unitPrice: number; packWeightKg?: number | null; packVolumeM3?: number | null }`
- `freightBasis(mode, line): number` — quantité × prix, poids ou volume (0 si la donnée manque)
- `allocateFreight(freight, mode, lines): number[]` — parts entières, somme = fret, reste d'arrondi sur la plus forte base ; tout à 0 si la somme des bases est nulle
- `landedUnitPrice(unitPrice, share, quantity): number` — prix de revient d'un colis, arrondi

- [ ] Tests : 100 000 F + 20 000 F de fret à la valeur (60/40 → 12 000 / 8 000) ; au poids ; au volume ; reste d'arrondi (100 F sur trois lignes égales → 34/33/33) ; bases nulles → zéros ; fret 0 → zéros.
- [ ] Voir les tests échouer, écrire la fonction, voir les tests passer, valider.

### Task 2 : données et service

**Files:** Modify `prisma/schema.prisma`, `src/server/schemas.ts`, `src/server/services/stock.ts` · Create `prisma/migrations/20261215090000_purchase_freight/migration.sql` · Test `tests/integration/stock.test.ts`

**Interfaces — Consumes:** Task 1. **Produces:**
- `SupplierProduct.packWeightKg` (`pack_weight_kg` Decimal(12,3)?), `packVolumeM3` (`pack_volume_m3` Decimal(12,5)?)
- `PurchaseOrder.freight` (Int, défaut 0), `freightMode` (enum `FreightMode`, défaut `VALUE`)
- `upsertSupplierProduct` accepte `packWeightKg`, `packVolumeM3`
- `createPurchaseOrder` / `updatePurchaseOrder` acceptent `freight`, `freightMode` ; le fret seul reste modifiable en statut `SENT`
- une commande renvoyée porte `freight`, `freightMode`, `landedTotal`, et par ligne `freightShare`, `landedUnitPrice`
- réception : coût unitaire = `round((unitPrice + freightShare / quantity) / packSize)`

- [ ] Tests d'intégration : réception avec fret à la valeur (coût majoré, prix fournisseur inchangé) ; mode Poids refusé si un poids manque, accepté sinon et réparti au poids ; réception partielle puis totale ; fret modifiable en `SENT`, refusé après réception ; commande sans fret inchangée (test existant).
- [ ] Voir échouer, migrer, implémenter, voir passer, valider.

### Task 3 : écrans

**Files:** Modify `src/app/admin/stock/orders/page.tsx`, `src/app/admin/stock/suppliers/page.tsx`, `docs/GUIDE-UTILISATEUR.md` · Test `e2e/stock.spec.ts`

- [ ] Article fournisseur : champs « Poids du colis (kg) » et « Volume du colis (m³) ».
- [ ] Commande : champ « Fret et frais d'approche (F) », bouton à trois positions « Valeur | Poids | Volume » (Poids/Volume désactivés avec la liste des articles à compléter), part de fret et prix de revient par ligne, pied « Marchandise / Fret / Total rendu ». Fret modifiable depuis la fiche d'un bon envoyé.
- [ ] Vérifier dans le navigateur, mettre à jour le guide, valider.
