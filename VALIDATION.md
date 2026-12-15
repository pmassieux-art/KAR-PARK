# Validation — 2 octobre 2026

## Résultats vérifiés

- 59 tests automatisés réussis sur des bases temporaires : 500 véhicules, droits d’accès, conflits, redémarrage, import CSV/Oovoom, absence de doublon, références, conservation des valeurs inconnues, pièces documentaires, confirmation OCR obligatoire, relevés, réservations, barèmes fiscaux, illustrations, couverture des modules par la navigation, recherche et préférences de découverte.
- OCR réellement exécuté dans le navigateur sur une facture PNG fictive : confiance moteur 94 %, référence TEST-2026-42, date 02/10/2026, fournisseur Garage Exemple, total 120 € TTC reconnus. Après relecture, passage à « Validé » et création de la dépense liée.
- Pages de scan et fiscalité ouvertes, sans erreur de console constatée.
- Parc réel en base : 462 véhicules, 409 actifs, 53 archivés, 49 conducteurs, 13 sites, un compte utilisateur existant conservé, 143 colonnes source par véhicule, 449 kilométrages inconnus. Taille de l’état : environ 1,94 Mo.
- Service local redémarré sur le port 4317 ; réponse HTTP 200. L’écran de connexion est ouvert ; aucune réinitialisation du compte existant.
- Sauvegarde SQLite avant migration et avant import. Original CSV non modifié.

## Limites de la validation

- PDF texte et PDF scanné vérifiés en navigateur (voir correctif ci-dessous). Pas de recette visuelle d’un PV scanné ; extraction textuelle PV testée automatiquement.
- Pas de connexion ANTAI, ni dépôt de désignation. Accès utilisateur uniquement par Oovoom.
- Aucune fiche fiscale réelle qualifiée : montant du parc non calculable. La taxe incitative des grandes flottes et les cas fiscaux particuliers ne sont pas implémentés.
- Pas de recette de charge multiutilisateur, audit de sécurité indépendant, ni déploiement partagé distant.
- Le CSV ne fournit pas les factures et pièces jointes, ni tous les historiques des modules Oovoom. Seul le parc fourni a été migré.

## Contrôle graphique DPA × DRON

Le 2 octobre 2026 : service principal et feuille de style répondent HTTP 200 ; tableau de bord, parc et formulaire contrôlés en navigateur à 1366 px et 390 px. À 390 px, largeur utile et largeur de page égales (375 px avec barre de défilement), tableau défilant dans son conteneur. Aucune erreur console sur la recette. Aperçu enregistré sur le parc de démonstration, sans écriture dans le parc réel.

Compétence : nom, description, référence et intégrité de la copie source contrôlés. Le vérificateur Python fourni ne peut pas s’exécuter faute du module PyYAML ; contrôle de structure réalisé séparément.
Contrôle final : le parc réel est également affiché après connexion, avec 462 véhicules, 409 actifs et 53 archivés. La compétence a été copiée dans le dossier utilisateur Codex et les trois fichiers installés ont été comparés par empreinte à la version préparée.

## Illustrations des modèles — intégration vérifiée

84 photographies récupérées sur Wikimedia Commons, crédits et licences conservés, vues sur planches de contrôle avant publication. Corrections des mauvaises marques issues de redirections encyclopédiques (Jumper, Boxer, Expert, Partner), des variantes Sportback/SW et EC40. 106 libellés associés, soit 415 véhicules ; 47 véhicules restent à illustrer (22 libellés). Vignettes dans le parc et photos dans les fiches, mention Illustration, crédits et provenance. Les fichiers sont servis localement après connexion, sans requête externe lors de la consultation du parc. Une photographie candidate n'est jamais affichée avant sa vérification.

L'utilisateur a donné son accord explicite le 2 octobre 2026 à la recherche des seules marques et modèles sur Wikipédia/Wikimedia Commons. Les photographies et les métadonnées des sources ont été téléchargées après cet accord.

Catalogue et images vérifiés par tests : consultation lecteur autorisée, absence de connexion refusée, fichiers non référencés refusés, formats JPEG/PNG et crédits présents, aucune photographie distribuée sans référence dans le catalogue. Parc réel affiché avec 415/462 illustrations, images chargées et fiche Peugeot 208 ouverte avec auteur/licence/source. Aucun message console d'erreur constaté. Largeur mobile contrôlée : largeur de page et largeur utile égales (375 px). Révision métier 1 conservée.

Aperçus : `../apercu-parc-photos.png` et `../apercu-fiche-photo.png`. La distribution ZIP inclut les photographies, leur catalogue et les crédits, et exclut la base de données et les comptes.

## Expérience utilisateur et logo — 2 octobre 2026

- Logo fourni copié sans modification : SHA-256 `15A4C7E57342A1983AC90DC4FB1AE7CA835A4E98964A59A063B23360EF170026`. Service HTTP image/png et affichage sur fond bleu vérifiés.
- Recette dans l’espace fictif distinct : accueil, visite de Théo jusqu’à « J’ai compris », mémorisation du guide terminé, recherche « convocation », ouverture par Entrée, conseils Convocations, formulaire et aide dépliable, fermeture sans saisie, recherche d’outils « facture », raccourci Ctrl K, recherche d’une plaque sans tirets et ouverture directe de sa fiche.
- Contrôle mobile à 390 px : largeur utile et largeur de page égales (375 px), logo chargé, menu fermé masqué, ouverture/fermeture du menu et accès à Tous les outils, nom accessible du bouton Théo, panneau d’aide lisible. Taille habituelle restaurée après recette.
- Aucun message console d’erreur constaté dans la recette. Service principal relancé et HTTP 200 contrôlé avant l’actualisation du navigateur.
- Parc réel affiché sur le nouvel accueil : 462 véhicules dont 409 actifs et 53 archivés, 49 conducteurs. Aucune saisie métier réalisée pendant ces contrôles.

Aperçu final : `../apercu-aide-theo-dron.png`. Limite : recette de scénarios ciblés ; aucune étude d’utilisabilité avec des collaborateurs réalisée. Théo est un guide local scénarisé, pas un assistant d’IA connecté.

## Correctif PDF et OCR — 2 octobre 2026

- Cause reproduite dans le code installé : PDF.js 6.3.289 expose destroy sur PDFDocumentLoadingTask, pas sur PDFDocumentProxy. Le nettoyage utilisait le mauvais objet et rejetait le résultat de lecture. Nettoyage corrigé pour les succès, erreurs et documents de plus de 20 pages ; canvases libérés après les erreurs ; PDF sans texte rejeté sans faux succès dû aux marqueurs de page. Référence : https://mozilla.github.io/pdf.js/api/draft/api.js.html.
- 55 tests passent, dont un vrai PDF de deux pages avec le moteur installé, la lecture suivante, le refus à 21 pages, les branches scannées/vides/invalides/protégées et le cycle serveur de relecture. Régressions droits, conflits et documents validés couvertes. Les tests Node de PDF texte signalent uniquement l’absence des URL de polices du navigateur ; la recette navigateur ci-dessous utilise les polices locales servies.
- Recette navigateur dans une base isolée : lot PDF texte, PDF scanné et PNG, trois succès et aucun échec. Facture scannée : score moteur 89 %, référence TEST-2026-42, date 02/10/2026, fournisseur Garage Exemple et 120 € reconnus. PNG : 94 %. Aucun message console d’erreur.
- Document utilisateur Fontana : archivage sans lecture puis bouton Lire le document et relecture exécutés dans la base de recette. Quatre pages, 3 725 caractères extraits du PDF, référence 827327, plaque GC-951-ME, 728 € TTC et date 24/06/2026. Date explicitement liée à « facture n° … du … » désormais reconnue. Fournisseur laissé à renseigner, sans inférence depuis le destinataire. Aucun enregistrement de dépense réalisé. Aperçu : ../verification-lecture-fontana.png.
- Service principal mis à jour et réponse HTTP vérifiée. Copie de sauvegarde locale avant intervention : work/fleet-before-ocr-fix.sqlite. L’original réel est inchangé et reste à vérifier ; sa relecture dans l’espace principal nécessite la reconnexion de l’utilisateur. La session de test sur le même hôte a remplacé le cookie du navigateur (les cookies ne sont pas séparés par port) ; utiliser localhost pour une prochaine recette isolée de 127.0.0.1. Aucun compte ni mot de passe réel modifié.

## Lanceur du Bureau — 5 octobre 2026

- Diagnostic : le dossier APPLICATION FLOTTE AUTOMOBILE du Bureau contenait la version 1, sans véhicule ni compte. Son service occupait le port 4317 et son lanceur n’ouvrait pas de navigateur. La réponse HTML active correspondait exactement à cette ancienne copie. La version suivie dans Documents/Codex contient toujours 462 véhicules et un document.
- Le lanceur du Bureau pointe maintenant vers la version suivie, sans copier ni remplacer les bases. L’ancien lanceur est conservé dans work/repair-desktop/DEMARRER-ancienne-version.cmd. Lanceur remplacé après autorisation d’écriture. La notice LIRE-POUR-OUVRIR.txt reste préparée dans work/repair-desktop : sa création sur le Bureau a été refusée par le système malgré l’autorisation sur ce fichier.
- LANCER.mjs démarre le service en arrière-plan, attend sa disponibilité et sa correspondance avec le dossier de données attendu, puis ouvre le navigateur. Les ouvertures suivantes réutilisent le service. Un autre service ou une autre base sur le port produit un message explicite sans arrêt automatique.
- 59 tests passent, dont le démarrage réel sur une base temporaire, le second lancement sans deuxième serveur, le refus d’une autre base, et le maintien de l’authentification métier. Le lanceur installé sur le Bureau a été exécuté avec --no-open et confirme que DRON Flotte est prêt.
