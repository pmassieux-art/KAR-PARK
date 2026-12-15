# DRON Flotte — Application de la charte DPA × DRON

Date : 26 octobre 2026.

Compétence appliquée : `charte-graphique-dpa-dron`, d'après sa référence `Charte_graphique_DPA_DRON.md`.

## Présentation

- Navigation bleu profond, rubrique active bleue avec repère jaune.
- Typographies Aptos / Arial / Helvetica ; titres Aptos Display si disponible.
- Fonds blancs et gris clair, en-têtes de tableaux bleus à texte blanc.
- Composants harmonisés avec des angles légèrement arrondis, sans ombres décoratives.
- Vert réservé aux états positifs ; rouge et jaune maintenus pour les signaux utiles avec leurs libellés.
- Focus clavier contrasté et commandes tactiles d'au moins 44 px pour les boutons concernés sur petit écran.
- Logo blanc déjà fourni conservé sans modification. Couleurs issues de la palette de travail indicative de la compétence, non certifiées comme couleurs officielles.

## Périmètre

Modification des seuls fichiers de style `public/dpa.css` et `public/experience.css`. Aucun changement de logique métier, de compte ou de donnée du parc. Les fonctions et la navigation existantes, y compris le guide Théo, sont conservées.

## Vérifications

- 59 tests existants réussis sur une copie isolée avec les mêmes fichiers applicatifs et dépendances.
- Contrôle visuel de l'accueil, du tableau des véhicules et du formulaire d'ajout sur ordinateur.
- Recherche sans résultat et filtre « Disponible » vérifiés sur données de démonstration.
- Contrôle mobile à 390 × 844 px : menu ouvrable et refermable, navigation vers l'accueil ; aucune largeur supplémentaire de page (375 px de contenu et 375 px de largeur utile, hors barre de défilement).
- Aucune erreur de console observée dans les parcours contrôlés.
- Les captures de livraison présentent exclusivement des données fictives et portent la mention de démonstration.

Les tests PDF existants émettent un avertissement de chargement de police dans leur environnement de test ; leur lecture et leurs contrôles restent réussis. Aucun nouveau test OCR visuel n'a été effectué pour cette modification de styles.

## Sauvegarde

Les deux styles précédents sont conservés dans le sous-dossier `backups/charte-20261026-*` de l'installation. Pour revenir à cette présentation, restaurer les deux fichiers CSS correspondants puis actualiser la page.
