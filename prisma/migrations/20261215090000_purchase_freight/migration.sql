-- Fret dans le prix de revient : fret et clé de répartition sur la commande, poids et volume du colis sur l'article fournisseur
CREATE TYPE "FreightMode" AS ENUM ('VALUE', 'WEIGHT', 'VOLUME');

ALTER TABLE "purchase_orders" ADD COLUMN "freight" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "freight_mode" "FreightMode" NOT NULL DEFAULT 'VALUE';

ALTER TABLE "supplier_products" ADD COLUMN "pack_weight_kg" DECIMAL(12,3),
ADD COLUMN "pack_volume_m3" DECIMAL(12,5);
