# Atelier Flotte — version 2

Application française de gestion partagée de parc, étendue à partir des fonctions observées dans votre accès Oovoom. Ce logiciel n’est pas un produit Oovoom et ne revendique pas une équivalence complète à ses services connectés.

## Votre parc importé le 2 octobre 2026

462 véhicules : **409 non archivés et 53 archivés**, 49 conducteurs et 13 sites. Aucun doublon d’immatriculation. Le compte existant est conservé. Les **449 kilométrages absents** restent inconnus. Les 143 colonnes d’origine sont consultables via le bouton **Fiche** du véhicule.

Source : `export_vehicules_2026-10-02_18-04-55.csv`. Rapport : `IMPORT-PARC-2026-10-02.json` (quantités et empreinte SHA-256). Sauvegarde SQLite avant import : `data/backups`. Les coûts et taxes de l’export restent des données d’origine, sans devenir automatiquement des dépenses ou calculs validés.

## Démarrer

1. Node.js 22.13 ou ultérieur est requis ; version LTS 24 conseillée.
2. Double-cliquer **DEMARRER.cmd** : le navigateur s’ouvre automatiquement lorsque le service est prêt.
3. Se connecter avec le compte existant. Le premier compte n’est à créer que pour une installation vide.
4. Ouvrir **Véhicules** pour rechercher, filtrer par site/statut et consulter les fiches.

Le lanceur installe les composants OCR/PDF si absents ; cette première installation nécessite Internet. Le service continue en arrière-plan après la fermeture du lanceur. Après un redémarrage du PC, relancer DEMARRER.cmd. Les diagnostics sont dans data/logs/demarrage.log. Les données persistent dans `data/fleet.sqlite`. L’archive de distribution exclut cette base, ses sauvegardes et vos identifiants.

## Fonctions disponibles

- Parc, conducteurs, entretiens, incidents, dépenses TTC, échéances, recherche, filtres et exports.
- Tâches, actions, devis, commandes, livraisons, renouvellements, contrats, convocations.
- Réservations avec refus des chevauchements confirmés ; planning de la semaine et liste des autres dates.
- Sites, parkings, garages, stocks de pneus, catégories, entreprises, car policy et offres saisies par l’équipe.
- Relevés kilométriques datés, états des lieux, registre des clés, commentaires et messages internes.
- Règles d’alertes sur dates, compteurs et dépenses ; analyse des coûts enregistrés.
- Documents et scan, préparation des dossiers PV, calcul fiscal 2026 détaillé.
- Comptes administrateur/gestionnaire/lecteur, journal, transactions et protection contre les modifications concurrentes.

Les conducteurs sont distincts des utilisateurs de l’application. Un conducteur peut figurer sur plusieurs véhicules ; cela ne prouve jamais qu’il conduisait au moment d’une infraction.

## Scanner factures, PV et autres documents

Dans **Documents & scan**, sélectionner au maximum 20 documents : PDF de 20 pages maximum, JPEG ou PNG, 12 Mo par fichier. La lecture PDF et l’OCR français s’exécutent dans le navigateur avec les composants servis par votre application. Aucun service OCR externe n’est utilisé.

Les originaux sont conservés dans la base centrale avec empreinte anti-doublon. **Vérifier** ouvre les propositions de type, référence, date, montant et immatriculation. Plusieurs valeurs possibles laissent le champ vide. Relire l’original, choisir le véhicule, compléter et confirmer : une facture crée une dépense liée ; un PV crée un brouillon à vérifier. Le conducteur n’est jamais déduit automatiquement. **Conserver sans OCR** permet l’archivage et la saisie manuelle.

La confiance OCR n’est pas une garantie d’exactitude. Recette navigateur réussie sur une facture PNG fictive : date, référence, fournisseur et 120 € TTC reconnus, puis dépense créée après confirmation. PDF texte, PDF scanné et facture Fontana vérifiés dans le navigateur ; les champs restent à relire.

## Espace salarié (17 décembre 2026)

Adresse : **/espace** (ex. https://kar-park.vercel.app/espace), pensée pour le téléphone. Chaque conducteur y retrouve :

- **Mon véhicule** : immatriculation, modèle, agence, kilométrage, contrôle technique (alerte à 30 jours), prochain entretien, fin de contrat, assurance.
- **Documents** : scan de la carte grise et attestation d'assurance déposés par le gestionnaire, plus le résumé des champs connus de la carte grise (A, B, D, E, P.3, V.7).
- **Kilométrage** : relevé daté, refusé s'il est inférieur au dernier compteur ou dans le futur ; il alimente les relevés kilométriques (source « Conducteur »).
- **Factures** : carburant, recharge, péage, parking, lavage, entretien, autre ; photo (réduite avant envoi) ou PDF obligatoire. Statut À valider, Validée ou Refusée (avec motif).
- **Sinistre** : bouton vers **K-assure** avec un lien pré-rempli (paramètres `immatriculation, vehicule, parc, vin, agence, conducteur, email, telephone, matricule, assureur, contrat, date, source=kar-park`). K-assure doit lire ces paramètres pour préremplir sa déclaration.

Gestion : menu **Espace salariés** (rubrique « À suivre »).

- **Accès des conducteurs** (administrateur) : création d'un compte « Salarié conducteur » rattaché à la fiche conducteur, avec mot de passe provisoire, ou rattachement d'un compte existant. Un compte salarié ne voit que les véhicules affectés à sa fiche ; toute autre API lui est refusée côté serveur.
- **Factures de charge** (gestionnaire) : contrôle du justificatif, correction possible de la nature et du montant, puis validation (crée la dépense TTC sur le véhicule avec le justificatif) ou refus motivé. Ces justificatifs ne sont pas validables depuis Documents & scan (pas de double dépense).
- **Documents conducteurs** : dépôt par véhicule ou pour toute la flotte (attestation flotte), retrait ou nouveau partage.
- **K-assure** (administrateur) : adresse de déclaration, par défaut https://k-assure.vercel.app/.

Base : colonne `users.driver_id`, tables `employee_claims` et `employee_config` (migration Supabase « espace_salarie » appliquée le 17/12/2026, voir `schema-postgres.sql`). Code : `employee-server.mjs`, `public/salarie.*`, `public/employee-admin.*`. Tests : `tests/employee.integration.test.mjs`.

## PV et ANTAI — désignation et paiement (15 décembre 2026)

**L’ANTAI ne publie pas d’API ouverte.** Trois canaux existent : désignation individuelle (10 véhicules ou moins), **Espace gestionnaire de flotte** (entreprises.antai.gouv.fr, plus de 10 véhicules) et **convention ANTAI** d’automatisation (flottes de plus de 1 000 véhicules). Le paiement ne passe pas non plus par une API publique : amendes.gouv.fr, téléphone ou buraliste agréé.

L’écran **PV & ANTAI** couvre les deux modes :

- **Désigner** : propositions de la personne qui avait le véhicule à l’heure des faits, classées par fiabilité : location client (nouveau module **Locations clients**), départ/retour du Pool, réservation, registre des clés, puis affectation actuelle (faible). Une case de vérification est obligatoire. Salarié ou **client locataire** (société : raison sociale, SIRET, adresse ; particulier : identité et permis).
- **Échéance** : 45 jours après la date d’envoi de l’avis (art. L121-6), la date de l’avis restant prioritaire si elle est plus proche. Alertes à 14 jours. Rappel : 675 € par avis non désigné.
- **Exporter le lot (Espace gestionnaire)** : CSV des dossiers prêts (ou de la sélection) avec toutes les données à saisir ; fiche **Dossier** avec boutons Copier champ par champ. Puis **Dépôt effectué** : canal, date, référence et justificatif.
- **Convention ANTAI** (désactivée par défaut, administrateur uniquement dans **Paramètres ANTAI**) : référence de convention obligatoire, transport par dossier d’échange (`data/antai-echange/depot`, ou `ANTAI_EXCHANGE_DIR`) ou HTTPS. Jeton et certificat client uniquement par variables d’environnement `ANTAI_CONVENTION_TOKEN`, `ANTAI_CLIENT_CERT`, `ANTAI_CLIENT_KEY`. Les accusés JSON déposés dans `retour` sont lus par **Lire les accusés ANTAI**. **Le format `DRON-FLOTTE-DESIGNATION-1` est un format interne : il devra être aligné sur le cahier des charges remis par l’ANTAI à la signature de la convention.** Historique des envois conservé.
- **Régler** : barème par classe (minorée, forfaitaire, majorée) et dates limites chèque / paiement électronique (+15 jours), lien amendes.gouv.fr, enregistrement de la transaction, création d’une dépense « Amende » sur le véhicule, coût à la charge de l’entreprise, du salarié ou du client, montant et suivi de **refacturation**.

Montants indicatifs : l’avis fait foi. Payer ne dispense pas de désigner quand la désignation est obligatoire. Sources vérifiées le 15/12/2026 : https://www.antai.gouv.fr/en/fleet-manager/ · https://www.antai.gouv.fr/en/designations/ · https://www.antai.gouv.fr/en/payment/ · https://www.amendes.gouv.fr/fr/tai/faq

Sauvegarde avant cette évolution : `backups/antai-20261215T104818Z` (code et base). Tests : `npm test` (97 réussis, dont `tests/antai.test.mjs` et `tests/antai.integration.test.mjs`).

## BVM & Remorque (15 décembre 2026)

Rubrique dédiée aux **bases vie mobiles, roulottes de chantier et remorques** louées. Ce sont des fiches du parc marquées par un type de matériel, donc les PV, dépenses et documents fonctionnent comme pour les véhicules.

- **Parc** : import CSV (colonnes obligatoires Immatriculation et Type, puis N° de parc, Modèle, Agence, Statut ; modèle téléchargeable), saisie manuelle, mise à jour par immatriculation. Les matériels déjà présents dont le modèle évoque une base vie, une roulotte ou une remorque sont proposés au reclassement (5 trouvés dans votre parc : 4 « ysm BASE VIE » et 1 « remorques dms »).
- **Locations clients** : pour chaque contrat, qui assure la traction (client, transporteur mandaté par le client, transporteur mandaté par Dron, Dron) et l'identité du transporteur, avec le créneau de transport.
- **PV** : la location couvrant la date des faits est retrouvée même si l'avis arrive des semaines après la fin du contrat. Le client locataire est proposé, ou le transporteur si Dron a mandaté le transport et que les faits tombent pendant le transport. Bouton **Courrier client** : lettre prête à copier ou à envoyer par e-mail. Avant tout paiement sur un matériel loué, un avertissement rappelle que **payer vaut reconnaissance de l'infraction et ferme la désignation**.
- **Refacturation** : montant payé + frais de gestion forfaitaires (Paramètres ANTAI), à condition qu'ils figurent dans vos conditions générales de location.

Fondements (à faire valider par votre conseil) : responsabilité pécuniaire du locataire, art. L121-2 et L121-3 du Code de la route ; le paiement de l'amende forfaitaire vaut reconnaissance de l'infraction (ANTAI). Le forfait post-stationnement (stationnement payant) n'est pas une contravention ANTAI et suit une procédure communale distincte.

### Import du parc BVM et roulottes depuis blgCloud (15/12/2026)

Source : `Export Matériels 2026-12-15 13_31.csv` (1 302 matériels). Fichier préparé : `IMPORT-BVM-2026-12-15.json`.

- **1 128 matériels importés** : 337 BVM et 791 roulottes (de chantier, aménagées autonomes, R15 isolées). Parc « location courte durée », sous-location, société et catalogue actifs ; 30 épaves, vols et occasions en « Archivé ». **174 matériels du parc « client » exclus.**
- Statut : « En service » si un contrat blgCloud couvre le 15/12/2026, sinon « Disponible ». Agence = sous-exploitant blgCloud.
- **82 fiches « SANS-IMMAT-<n° de parc> »** : 78 sans immatriculation dans blgCloud et 4 doublons d'immatriculation (FP 561 EC, GE-153-RD, CJ 098 BR, HG-240-GE portées par deux n° de parc). Filtre « Immatriculation à compléter ».
- **730 locations clients** reprises du contrat en cours ou du dernier contrat de chaque matériel (362 contrats sans client et 17 transferts entre agences DRON ignorés). SIRET, transporteur et identité des particuliers ne sont pas dans l'export : à compléter lors d'un PV. 10 adresses incomplètes.
- Seul le dernier contrat de chaque matériel figure dans l'export : pour un PV portant sur un contrat plus ancien, saisir la location à la main.

**Lancer l'import** : double-cliquer `IMPORTER-BVM.cmd`. Il arrête le service DRON Flotte, sauvegarde la base (`data/backups/before-bvm-*.sqlite`), importe, écrit `IMPORT-BVM-RAPPORT-*.json` puis relance le service. Ré-exécutable sans doublon (rapprochement par identifiant blgCloud). Aperçu sans écriture : `node import-bvm.mjs IMPORT-BVM-2026-12-15.json --preview`.

**Correctif** : l'enregistrement des grosses bases pouvait corrompre un caractère accentué coupé entre deux paquets réseau (« Société » devenait illisible) et refusait les sauvegardes de plus de 3 Mo. Lecture désormais en octets puis décodage UTF-8, limite portée à 30 Mo pour la sauvegarde du parc.

## Refonte « consultation » (15 décembre 2026)

- **Accueil orienté information** : recherche dominante (plaque, n° de parc, client en location, n° d'avis, outil), 4 chiffres clés (véhicules actifs, BVM et roulottes en location, PV à traiter, échéances), « À traiter en priorité » trié par date et « Consulter par rubrique » avec volumes. Le bandeau Théo devient le bouton « Prendre mes repères ».
- **Véhicules** : la liste ne montre plus que les véhicules ; les BVM, roulottes et remorques restent dans leur rubrique (lien en tête de liste). Le compteur du menu suit la même règle.
- **Listes plus denses** : vignettes et lignes réduites (environ 73 px au lieu de 95 à 107 px), en-tête de tableau fixe au défilement, actions sur une ligne.
- **Messages longs repliables** (règle BVM, mode ANTAI).
- Feuille `public/refonte.css` chargée en dernier : la supprimer de `index.html` rétablit l'apparence précédente. Sauvegarde : `backups/refonte-20261215T124822Z`.

## Simulateur fiscal & TCO (15 décembre 2026)

Menu **Simulateur fiscal & TCO** (rubrique « À suivre »). Jusqu'à 6 scénarios côte à côte (thermique, hybride, hybride rechargeable, électrique ; VP ou VU), chacun calculé en **achat** (comptant ou crédit), **LLD** et **crédit-bail**, sur 36, 48 ou 60 mois. Résultat : coût total avant et après IS, € par mois et par km, option la moins coûteuse signalée, détail cliquable.

Calculs : malus CO₂ (barèmes 2026 et 2027 au gramme), malus au poids (tranches 10 à 30 €/kg, abattements hybrides, électriques non éco-scorés dès le 01/07/2026, cumul plafonné), taxes annuelles CO₂ et polluants mois par mois (2026 avec changement du 1er mars, 2027), plafond d'amortissement et réintégration (achat et loyers), TVA récupérable (VP : énergie fossile 80 %, électricité 100 % ; VU : 100 %), énergie, entretien, assurance, économie d'IS, avantage en nature (barème du 01/02/2025, abattement électrique 70 % plafonné à 4 641,60 € en 2026) et charges patronales si le taux est saisi.

Limites : années au-delà de 2027 non publiées, derniers barèmes reconduits et signalés ; taxes annuelles et malus supposés non déductibles (à confirmer) ; réintégration LLD estimée, l'attestation du loueur fait foi ; taxe incitative de verdissement, NEDC, bonus et plus-values de cession non intégrés. Aucun prix, loyer ou consommation n'est prérempli : bouton « Charger un exemple fictif » pour découvrir l'outil. Scénarios conservés dans le navigateur, export CSV. Barèmes et sources datés dans l'onglet « Barèmes et sources ». Tests : `tests/tco.test.mjs` (montants publiés : 130 g/km = 983 € de malus en 2026, 1 504 € en 2027 ; taxe annuelle 683 € puis 932 €). Sauvegarde : `backups/tco-20261215T125613Z`.

## Audit charte DPA x DRON (15 décembre 2026)

Contrôle automatique des couleurs affichées sur 19 écrans : 13 couleurs hors palette corrigées par `public/charte.css` (chargée en dernier). Boutons secondaires bordés en Bleu DRON, champs en gris moyen, alertes en jaune DRON (la palette n'a pas de rouge), bandeaux en jaune clair et anthracite, textes secondaires en gris foncé, tableaux sans filet vertical, pied de page « DRON LOCATION • DPA | Achats & Innovation · KAR-PARK | Mois Année ». Typographie Aptos (repli prévu par la charte). Sauvegarde : `backups/charte-20261215T131530Z`.

## Identité DPA et signature (15 décembre 2026)

Logo DPA (fichier fourni, `public/dpa-logo.png`) en tête du menu et sur l'écran de connexion ; logo DRON à côté de la rubrique BVM & Remorque. Couleurs du logo DPA : bleu #005CAA, vert #A3C313, cyan #009CBB, utilisées en signature tricolore (bandeau haut, titres, chiffres clés, pied de page « DPA • DRON LOCATION »). PV : rouge clair « à désigner ou à régler », bleu « en cours auprès de l'ANTAI », vert « traité » (pastilles, liseré de ligne, légende), compteur rouge des PV à désigner dans le menu, échéances dépassées en rouge, compteurs sur les onglets. Exception à la palette de travail décidée par l'utilisateur. Feuille `public/signature.css`. Sauvegarde : `backups/signature-20261215T131958Z`.

## Effets « waou » (15 décembre 2026)

`public/wow.js` et `public/wow.css` : ouverture animée (logo DPA, signature tricolore, une fois par session, clic pour passer), compteurs qui défilent jusqu'aux chiffres clés, apparition en cascade des blocs à chaque écran, halo aux couleurs du groupe qui suit la souris sur les cartes, signature et soulignés qui se tracent, pastille des PV à désigner qui pulse, reflet sur les boutons principaux. Tout est désactivé si le poste demande de réduire les animations. Retirer les deux lignes de `index.html` rétablit l'affichage sans effet. Sauvegarde : `backups/waou-20261215T143337Z`.

## Fiscalité 2026 — anciennes TVS

Calcul des taxes annuelles CO₂ et polluants pour les véhicules détenus ou loués par l’entreprise : barèmes progressifs WLTP/NEDC/puissance administrative, abattement E85 sous conditions, prorata journalier, détail des tranches, version de calcul et états conservés. L’année 2026 est déclarée en 2027.

La fiche fiscale doit préciser entreprise redevable, situation fiscale, période, régime et caractéristiques vérifiées. Sans ces informations, le résultat reste **non calculable**. Les exonérations exigent un motif et une référence justificative. Le total du parc reste non calculable si une fiche manque ; le sous-total calculable est séparé. Les véhicules archivés restent à examiner car ils ont pu être affectés durant l’année.

Le tarif polluants est ventilé avant/après le 1er mars 2026 selon L.421-108 et L.421-135. Chaque taxe est arrondie séparément par véhicule. Frais kilométriques remboursés, usages mixtes et situations particulières restent à instruire. **La taxe incitative distincte visant les grandes flottes n’est pas incluse.** Contrôler les résultats préparatoires avant déclaration.

Sources vérifiées le 02/10/2026 :

- CIBS L.421-107 et suivants : https://www.legifrance.gouv.fr/codes/id/LEGISCTA000044603065
- Tarif polluants au 1er mars 2026 : https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000053545036
- Notice du tarif antérieur : https://www.impots.gouv.fr/sites/default/files/formulaires/2858-fc-sd/2025/2858-fc-sd_5283.pdf

## Importer un nouvel export Oovoom

L’import de l’écran Véhicules accepte le modèle CSV simplifié téléchargeable. Pour un export complet Oovoom à 143 colonnes, arrêter le serveur puis utiliser :

```text
node import-oovoom.mjs "chemin/export.csv" --preview
node import-oovoom.mjs "chemin/export.csv" --apply
```

L’import complet met à jour par immatriculation normalisée, conserve les identifiants et sauvegarde la base avant écriture. Relire l’aperçu : les champs du nouvel export remplacent ceux de la fiche importée. Les véhicules absents du fichier restent conservés. Redémarrer le serveur après import.

## Partage et limites

Les collaborateurs doivent accéder à **une instance centrale unique**, hébergée durablement avec volume persistant, HTTPS et sauvegardes. L’application locale livrée n’est pas un hébergement partagé déjà déployé.

Pour l’hébergement : `HOST=0.0.0.0`, `PORT=4317`, `PUBLIC_ORIGIN=https://flotte.votre-domaine.fr`, `FLEET_DATA_DIR=/volume/persistant`. Placer un reverse proxy HTTPS devant le port Node privé. Une seule instance applicative écrit dans SQLite. Sauvegarder via SQLite ou serveur arrêté ; ne pas copier uniquement le fichier principal pendant des écritures WAL.

Sessions de huit heures, cookies HttpOnly/SameSite et Secure sous HTTPS, mots de passe hachés avec scrypt, originaux protégés par authentification. Pas de MFA/SSO, de séparation des droits par site, ni de sauvegarde distante automatique. Les exports métier ne remplacent pas une sauvegarde SQLite complète des documents et comptes.

Télématique/GPS, carburant, garages, loueurs, armoires à clés, assureurs, signatures et notifications externes restent non connectés. Les règles internes ne reproduisent pas le moteur propriétaire d’approbation Oovoom. Les graphiques utilisent les seules dépenses enregistrées, pas un TCO exhaustif. Le journal compte les changements sans conserver toutes les anciennes valeurs. La pagination est côté navigateur ; les tests ne simulent pas des centaines de connexions simultanées.

## Vérification

`npm test` : 59 tests réussis (500 véhicules, rôles, conflits, persistance, import Oovoom, pièces, confirmation OCR, réservations, barèmes, photos, navigation et recherche d’outils). Recette navigateur du scan PNG vers une dépense sur une base fictive distincte. Le parc réel et ses colonnes ont été vérifiés en base et affichés dans le navigateur avec le compte existant.

## Charte graphique DPA × DRON — 2 octobre 2026

L’interface utilise l’identité **DRON LOCATION · Groupe DPA**. Le thème `public/dpa.css` applique la palette de travail du document utilisateur `Charte_graphique_DPA_DRON.md` : bleu #005A9C / #003E6F, jaune #F4C300, neutres dominants et vert pour les états positifs. La couche `public/experience.css` apporte une interface plus aérée et des repères de navigation. Les couleurs indicatives ne sont pas présentées comme des références officielles. Le logo blanc fourni par l’utilisateur (`logo.png`) est utilisé sans retouche sur fond bleu dans le menu et sur la connexion. Les polices utilisent celles disponibles sur le poste, sans téléchargement externe.

La compétence réutilisable **charte-graphique-dpa-dron** comprend les règles et une copie intégrale de la source. Le rendu a été vérifié sur grand écran et mobile, notamment les tableaux et le formulaire véhicule. Les données du parc ne sont pas modifiées par cette refonte.

## Photographies illustratives — 2 octobre 2026

84 photographies de modèles illustrent 106 libellés de modèles, soit **415 des 462 véhicules importés**. Les 47 autres véhicules (22 libellés) restent « À illustrer » : modèle insuffisamment précis ou absence de photographie fiable identifiée. Liste : `../photos-modeles-a-completer.csv` dans les livrables locaux.

Cliquer sur une vignette ou sur **Fiche** pour afficher la photo, son auteur, sa licence et le lien vers le fichier original. La mention **Illustration** reste visible. Génération, motorisation, couleur, carrosserie et équipements peuvent différer du véhicule réel. Les photos ne constituent pas des preuves d'état, d'affectation ou d'identité du véhicule.

Catalogue et images stockés dans `public/vehicle-photos`, servis uniquement après connexion. Aucun appel à un site externe lors de l'affichage des véhicules. La recherche initiale a utilisé uniquement les marques et modèles sur Wikipédia/Wikimedia Commons, avec l'accord explicite de l'utilisateur ; aucune immatriculation, aucun VIN ni renseignement de conducteur n'a été transmis. Crédits complets : [PHOTOS-CREDITS.md](PHOTOS-CREDITS.md). Conserver ce fichier et le catalogue lors d'une redistribution.

## Prise en main et Théo — 2 octobre 2026

- **Accueil** : trois accès directs pour retrouver un véhicule, scanner un document ou organiser la semaine. Les chiffres essentiels et quatre repères de découverte complètent l’écran.
- **Menu simplifié** : fonctions quotidiennes visibles, puis **Tous les outils** pour retrouver chaque module par famille ou par recherche. L’ancien tableau de bord reste accessible par **Indicateurs**.
- **Recherche rapide** : bouton en haut de l’écran ou **Ctrl K / Cmd K**. Une plaque ouvre directement sa fiche ; un mot comme « facture » ou « convocation » retrouve l’outil. Entrée ouvre le premier résultat et Échap ferme la recherche.
- **Théo** : compagnon chaleureux et discret accessible en bas de l’écran. Conseils propres à chaque page, visite en trois repères, surlignage de la zone concernée et aide dépliable dans les formulaires. L’utilisateur ouvre et ferme l’aide librement. Sur grand écran, l’aide laisse de la place aux actions ; sur mobile, elle prend la forme d’un panneau compact.
- **Mobile et clavier** : menu avec libellés, focus visible, recherche accessible au clavier, prise en compte de la réduction des animations.

Théo est un guide local de l’interface avec des conseils préparés, sans modèle d’IA connecté ni action autonome. Il n’envoie pas de messages ou de déclarations et ne modifie pas les données. La progression de découverte mémorise seulement les pages visitées et guides terminés dans ce navigateur, séparément pour chaque compte ; elle n’est pas un indicateur d’avancement métier et n’est pas synchronisée entre appareils. Les données du parc restent dans la base centrale existante.

## Lecture PDF et reprise des documents archivés

La lecture utilise le texte intégré du PDF lorsqu’il est exploitable ; les pages sans texte passent par la reconnaissance OCR locale en français. Un PDF entièrement vide est signalé en échec. Les résultats restent à vérifier avant toute création de dépense ou de PV.

Un original déjà archivé peut être traité avec **Lire le document**, puis **Relire le document** si nécessaire. L’original et son identifiant sont conservés. La relecture reste interdite pour un compte lecteur ou un document validé, et les modifications concurrentes sont contrôlées. La fin d’un lot indique les nombres de réussites et d’échecs.

## Mise en ligne (Vercel + Supabase)

- Base : si la variable `DATABASE_URL` est définie, KAR-PARK utilise PostgreSQL (Supabase) au lieu de `data/fleet.sqlite` (`pg-sync.mjs`, `pg-worker.mjs`, schéma `schema-postgres.sql`). Sans elle, rien ne change en local.
- Vercel : `api/index.mjs` sert toute l'application, `vercel.json` (région Dublin `dub1`, au plus près de la base Supabase en Irlande). Variables : `DATABASE_URL` (Supabase, Transaction pooler), `PUBLIC_ORIGIN` (adresse https publique).
- `MIGRER-SUPABASE.cmd` : copie complète de la base locale vers Supabase (sauvegarde locale avant, saisie masquée de la chaîne de connexion, jamais enregistrée).
- `PUBLIER-GITHUB.cmd` : envoie le code sur `github.com/pmassieux-art/kar-park`. `verifier-publication.mjs` bloque l'envoi si une base, une sauvegarde, un import ou un secret est présent.
- Limites en ligne : requêtes de 4,5 Mo maximum (pièces jointes et photos plus lourdes à compresser), transmission ANTAI par dossier non persistante, première initialisation uniquement en local.

## Attestations d'assurance des véhicules (31/12/2026)

- 1 530 mémos Filhet-Allard (contrat flotte SMA), repris de K-assure v0.24 : `library/vehicules/index.json` et `memos.pack`, plus l'attestation générique 2027 des engins loués sans immatriculation.
- Rattachement automatique par immatriculation : fiche véhicule, BVM & Remorque (bouton Assurance), espace salarié (Documents), écran « Attestations d'assurance » (toutes, avec ou sans fiche).
- Nouvelle édition : recopier les deux fichiers de `library/vehicules` depuis K-assure, puis publier.

## Passage vers K-assure (31/12/2026)

- Le bouton « Continuer vers K-assure » passe par `/api/me/kassure` : code à usage unique (2 minutes), échangé par le serveur K-assure sur `/api/kassure/exchange`. Aucune donnée personnelle dans le lien, aucun secret à configurer.
- K-assure ouvre l’espace du conducteur (même adresse e-mail) ou propose l’inscription.
