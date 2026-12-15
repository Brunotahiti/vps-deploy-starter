# Fret dans le prix de revient du stock

## Pourquoi

Le coût d'un ingrédient est aujourd'hui le prix payé au fournisseur, sans frais.
Sur des produits importés, le fret pèse lourd : les marges affichées sur les plats sont donc trop belles.
Le prix de revient doit inclure le fret.

## Objectifs

- Saisir le fret d'un arrivage sur la commande fournisseur.
- Choisir comment le répartir entre les lignes : à la valeur, au poids ou au volume.
- Faire entrer la part de fret dans le coût de l'ingrédient à la réception.
  Le coût moyen, les recettes, les préparations, la valeur du stock et le rapport suivent alors sans autre changement.

## Hors périmètre

- Droits de douane et taxes calculés automatiquement : ils se saisissent dans le même montant « Fret et frais d'approche ».
- Recalcul des coûts des commandes déjà reçues.
- Comptabilisation du fret comme dépense (la comptabilité n'est pas touchée).

## À ne surtout pas faire

- Changer le coût des commandes sans fret : une commande à fret nul doit donner exactement le même résultat qu'aujourd'hui.
- Polluer le prix fournisseur mémorisé avec le fret : il reste hors fret, pour que la prochaine commande propose le bon prix d'achat.

## Approches envisagées

1. **Fret par commande, réparti entre les lignes** — retenu. Fidèle à la facture du transitaire, un seul montant à saisir.
2. **Pourcentage fixe par fournisseur** — écarté : approximatif, et ne suit pas les variations d'un arrivage à l'autre.
3. **Fret saisi ligne par ligne** — écarté : trop de saisie, le transitaire facture l'arrivage entier.

Choix de Bruno : approche 1, avec un bouton pour choisir la répartition (valeur, poids ou volume).

## Ce que voit l'utilisateur

Sur une commande fournisseur :

- un champ **Fret et frais d'approche** (F CFP) ;
- un bouton à trois positions **Répartition : Valeur | Poids | Volume** (Valeur par défaut) ;
- par ligne : prix d'achat, part de fret, prix de revient unitaire ;
- en pied : total marchandise, fret, total rendu.

Les deux réglages restent modifiables tant que rien n'a été reçu.

Sur un article fournisseur : deux champs facultatifs, **Poids du colis (kg)** et **Volume du colis (m³)**.

## Règles

- Part de fret d'une ligne = fret × (base de la ligne ÷ somme des bases), où la base est :
  - valeur : quantité × prix d'achat ;
  - poids : quantité × poids du colis ;
  - volume : quantité × volume du colis.
- Les arrondis sont au franc ; le reste d'arrondi va sur la ligne la plus forte, pour que la somme des parts égale le fret.
- Poids ou volume ne peut être choisi que si toutes les lignes ont la donnée correspondante.
  Sinon le choix est refusé avec la liste des articles à compléter.
- À la réception, coût unitaire de l'ingrédient = (prix d'achat du colis + part de fret par colis) ÷ conditionnement.
- Réception partielle : seule la part de fret des quantités reçues est appliquée ; le solde suit les réceptions suivantes.
- Le total de la commande reste le total marchandise ; le fret est stocké et affiché à part.

## Décisions prises par Claude (à corriger au besoin)

- Poids et volume sont rangés sur l'article fournisseur (une saisie, réutilisée à chaque commande), pas ressaisis par commande.
- Unités : kg et m³.
- Une ligne dont l'article n'est lié à aucun ingrédient participe quand même à la répartition (elle prend sa part de fret).

## Laissé au constructeur

- Noms des champs et de la migration, mise en forme de l'écran, emplacement exact des tests.
- Le calcul de répartition est une fonction pure, testée seule.
