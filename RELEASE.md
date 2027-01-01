# Chamaccounts v1.4.0

Nouveau tableau de bord d’accueil (cockpit du mois), page Analyses dédiée aux graphiques, bilan comptable exportable en PDF, et filtres de colonnes sur les tableaux. Le module Soutien peut être masqué ; devises d’affichage, taux et regroupements Soutien sont enregistrés dans le profil.

### Changements par rapport à v1.3.2
- **Tableau de bord** : l’accueil `/` devient un cockpit du mois (sélecteur de mois, devise, KPI, situation budgétaire du mois et de l’année avec projection, état des comptes, points positifs / vigilance, dons si le module Soutien est actif)
- **Checklist « Données du mois »** : sur le tableau de bord, suivi budget de l’année, solde au 1er, transactions, et dons si Soutien est actif ; chaque étape a un lien « Y aller »
- **Analyses** : l’ancien tableau de bord graphique (soldes, mouvements, comparaison, tableaux, suivi annuel) est à `/analyses` ; `/dashboard` redirige toujours vers l’accueil
- **Navigation** : menu regroupé (Profil / Tableau de bord, données, comptabilité, Bilan PDF) ; Soutien disparaît du menu si le module est désactivé
- **Bilan PDF** : nouvelle page — aperçu budget vs réel et état des comptes (1er janvier → 1er du mois en cours, ou 1er janvier suivant si l’année est révolue), option « Masquer les lignes à 0 », export PDF A4
- **Budget annuel** : dans le suivi, case « Masquer les lignes à 0 » pour le détail par ligne
- **Filtres de colonnes** : filtres multi-valeurs façon tableur (recherche, tout sélectionner, vides, tri A→Z / Z→A) sur Tableau des transactions, Soldes des comptes, tableau des dons Soutien, tableaux Analyses et aperçu des transactions Support
- **Tableau des transactions** : le bouton du dernier import filtre le tableau sur ces lignes ; la suppression se fait ensuite via la case de masse
- **Soutien** : page en deux zones (saisie / analyse) ; un seul tableau « Tous les dons » avec plage de dates mémorisée ; totaux par titre et par projet alignés sur cette plage et la recherche ; un même projet peut figurer dans plusieurs sous-totaux
- **Profil — Soutien / dons** : activer ou masquer tout le module (données conservées) ; option d’afficher ou non les transactions bancaires typées Support sur la page Soutien ; aperçu lecture seule de ces lignes
- **Devises d’affichage** : un sélecteur unique par page (Analyses, comptabilité mensuelle, accueil, Soutien, bilan) ; sur Analyses, il remplace les devises d’axe distinctes par bloc
- **Persistance profil** : taux de change, devises d’affichage, sous-totaux projets Soutien et regroupements de titres enregistrés dans `AppState/*.json` (migration depuis le snapshot navigateur)
- **Import — mapping** : wizards transactions / soutien s’appuient sur les comptes (noms + alias) et types reconnus ; la colonne TYPE n’est auto-mappée que si les valeurs correspondent aux types du profil
- **Import soldes** : « Auto » infère DATE et comptes d’après les noms et alias des données reconnues
- **Compte Revolut épargne GBP** : « Revolut GBP Savings » / « REV GBP Savings » se résolvent vers le compte distinct `REV GBP S`
- **Plage de dates** : boutons précédent/suivant pour décaler la plage d’un mois, sur Analyses et Soutien
- **Comptabilité mensuelle** : devise d’affichage valable pour toute la page ; types sans budget et sans réalisé masqués ; barre d’outils du tableau collante
- **Visite guidée** : étape Analyses ajoutée ; étape Soutien omise si le module est désactivé

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.4.0-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.4.0-mac-x64.dmg` / `.zip` |
| macOS Apple Silicon | `Chamaccounts-1.4.0-mac-arm64.dmg` / `.zip` |
| Linux (AppImage) | `Chamaccounts-1.4.0-linux-x64.AppImage` |

[Télécharger v1.4.0](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.4.0)

---

# Chamaccounts v1.3.2

Wizard d’import transactions : exceptions pour importer des lignes détectées comme doublons (fausses détections).

### Changements par rapport à v1.3.1
- **Import transactions — doublons** : case « Exception » par ligne (et en-tête « Autoriser les doublons ») pour forcer l’import malgré une signature déjà présente
- **Cohérence UI** : ignorer une ligne retire automatiquement son exception ; message d’aside distinct quand l’exception est active

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.3.2-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.3.2-mac-x64.dmg` / `.zip` |
| macOS Apple Silicon | `Chamaccounts-1.3.2-mac-arm64.dmg` / `.zip` |
| Linux (AppImage) | `Chamaccounts-1.3.2-linux-x64.AppImage` |

[Télécharger v1.3.2](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.3.2)

---

# Chamaccounts v1.3.1

Import (devises, mapping, soutien) plus fiable, suggestions de listes reconnues, et outils d’édition du tableau des transactions.

### Changements par rapport à v1.3.0
- **Import transactions** : mapping Montant/Devise et « Amount EUR » corrigés ; détection auto de devise affichée dans le wizard ; signe montant / TYPE d’après les types reconnus
- **Import soutien** : anomalies dédiées (doublons fichier/lot, projet inconnu)
- **Données reconnues** : suggestions de types et comptes présents dans les transactions mais absents des listes
- **Tableau des transactions** : marquer pour suppression les lignes de la dernière importation ; sélection de toutes les lignes visibles
- **Comptabilité mensuelle** : filtre anomalies aligné sur les indices locaux du mois

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.3.1-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.3.1-mac-x64.dmg` / `.zip` |
| macOS Apple Silicon | `Chamaccounts-1.3.1-mac-arm64.dmg` / `.zip` |
| Linux (AppImage) | `Chamaccounts-1.3.1-linux-x64.AppImage` |

[Télécharger v1.3.1](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.3.1)

---

# Chamaccounts v1.3.0

Profils enrichis (AppState / SQLite), réglages profil dédiés, onboarding (checklist + visite), suivi budget annuel / mensuel, et wizards d’import renforcés.

### Changements par rapport à v1.2.1
- **Réglages profil** : page dédiée (devises, projets, comptes/types reconnus, profils de mapping CSV) — données stockées dans le profil (AppState / SQLite), plus seulement dans le navigateur
- **Onboarding** : checklist « premiers pas », offre de visite au premier lancement, menu d’aide / visite guidée
- **Budget** : suivi de consommation annuelle (prévu vs réel, avancement dans l’année) et barre de progression budgétaire sur la comptabilité mensuelle
- **Import** : collage CSV unifié, bannières de succès, wizards transactions / soldes / soutien améliorés (Support notamment)
- **Data Template** : fichiers AppState versionnés (projets, données reconnues, bilan, devises) pour la démo

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.3.0-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.3.0-mac-x64.dmg` / `.zip` |
| macOS Apple Silicon | `Chamaccounts-1.3.0-mac-arm64.dmg` / `.zip` |
| Linux (AppImage) | `Chamaccounts-1.3.0-linux-x64.AppImage` |

[Télécharger v1.3.0](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.3.0)

---

# Chamaccounts v1.2.1

Import CSV (wizard) : auto-catégorisation TYPE améliorée, revue des confiances, règles fixes TITLE→TYPE, et suggestions enrichies.

### Changements par rapport à v1.2.0
- **Auto-catégorisation TYPE** : suggestion depuis l’historique (similarité de libellés + stats mots), avec pourcentage de confiance dans le wizard
- **Revue auto-catégorisation** : fenêtre pour inspecter les suggestions, les appliquer, et gérer des **règles fixes** TITLE → TYPE (ex. « DM » → Shopping), sans doublons
- **Suggestions TYPE** : les types d’entrées/sorties reconnus (Paramètres) sont aussi proposés, même s’ils n’apparaissent pas encore dans le lot
- **Saisie wizard** : Entrée valide la prédiction comme Tab, puis passe à la ligne suivante ; un TYPE effacé ou modifié à la main n’est plus réécrit par l’auto-cat
- **Import / miroirs** : synchronisation CSV↔SQLite et améliorations du mapping (AMOUNT GBP, colonnes banque, etc.)

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.2.1-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.2.1-mac-x64.dmg` / `.zip` |
| macOS Apple Silicon | `Chamaccounts-1.2.1-mac-arm64.dmg` / `.zip` |
| Linux (AppImage) | `Chamaccounts-1.2.1-linux-x64.AppImage` |

[Télécharger v1.2.1](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.2.1)

---

# Chamaccounts v1.2.0

Stockage SQLite des données métier, devises de travail par profil, interface bilingue FR/EN, et profil Data Template enrichi pour la démo.

### Changements par rapport à v1.1.2
- **SQLite (sql.js)** : transactions, soldes et Support en base locale (CSV conservés comme miroirs dérivés)
- **Devises de travail** : wizard de premier lancement + réglages par profil (devise primaire / secondaires)
- **Internationalisation** : interface FR / EN (i18next)
- **Data Template** : ~60 transactions fictives sur 6 mois, soldes, Support, comptes/types reconnus, bilan 2026 avec budgets et affectations de types
- **Profil Data Template** : resynchronisation automatique des CSV démo (et listes Settings / bilan) depuis le bundle si la copie locale est obsolète ou vidée
- **Tableau des transactions** : la période affichée (mois ou « Tout ») est mémorisée entre les navigations
- **Performance** : virtualisation du tableau des transactions (`@tanstack/react-virtual`)

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.2.0-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.2.0-mac-x64.dmg` / `.zip` |
| macOS Apple Silicon | `Chamaccounts-1.2.0-mac-arm64.dmg` / `.zip` |
| Linux (AppImage) | `Chamaccounts-1.2.0-linux-x64.AppImage` |

[Télécharger v1.2.0](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.2.0)

---

# Chamaccounts v1.1.2

Conservation de « Ignorer » sur la page Soutien à l’import, et correctifs d’affichage des graphiques du tableau de bord.

### Changements par rapport à v1.1.1
- **Soutien** : la colonne `Soutien_ignorer` est préservée lors d’un import vers `src_transaction_data.csv` (plus de réinitialisation des lignes ignorées)
- **Dashboard — soldes** : échelle Y adaptée aux soldes négatifs ; suppression du bascule linéaire / logarithme
- **Dashboard — mouvements** : la ligne « Balance » n’est plus empilée avec les barres ; marges d’axe basées sur les totaux empilés visibles

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.1.2-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.1.2-mac-x64.dmg` / `.zip` |
| macOS Apple Silicon | `Chamaccounts-1.1.2-mac-arm64.dmg` / `.zip` |
| Linux (AppImage) | `Chamaccounts-1.1.2-linux-x64.AppImage` |

[Télécharger v1.1.2](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.1.2)

---

# Chamaccounts v1.1.1

Zip Mac : script pour retirer la quarantaine Gatekeeper, puis lancer l’app.

### Changements par rapport à v1.1.0
- **macOS (zip)** : fichier `Ouvrir Chamaccounts.command` à côté de l’app — retire `com.apple.quarantine` et ouvre Chamaccounts (pas de certificat Developer ID)
- Signature ad-hoc du `.app` au build, pour éviter le dialogue « application endommagée » une fois la quarantaine enlevée

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.1.1-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.1.1-mac-x64.dmg` / `.zip` |
| macOS Apple Silicon | `Chamaccounts-1.1.1-mac-arm64.dmg` / `.zip` |
| Linux (AppImage) | `Chamaccounts-1.1.1-linux-x64.AppImage` |

[Télécharger v1.1.1](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.1.1)

---

# Chamaccounts v1.1.0

Budget annuel générique, sans données personnelles dans le code ni les modèles de la release. Les feuilles de bilan, comptes et types vivent dans le profil utilisateur.

### Changements principaux
- **Feuille de bilan** : une année neuve n’a plus de lignes métier préremplies — uniquement Assets B/F → Bank, dont le réel est le total des comptes au 1er janvier
- **Bank** : la ligne peut être masquée, et le réel passé en saisie manuelle si besoin
- **Profils** : structure du bilan et affectation des types d’entrées/sorties sont enregistrées dans le profil (AppState), plus dans le binaire
- **Release publique** : modèles Data Template et défauts du code anonymisés (type `Firm`, plus de mapping nominatif)

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.1.0-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.1.0-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.1.0-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.1.0-linux-x64.AppImage` |

[Télécharger v1.1.0](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.1.0)

---

# Chamaccounts v1.0.12

Feuilles de bilan sans données personnelles dans le code ni les modèles ; ligne Assets B/F (Bank) réglable.

### Changements par rapport à v1.0.11
- **Budget annuel** : une feuille neuve ne contient que Assets B/F → Bank (total des comptes au 1er janvier). Plus aucune ligne métier préremplie dans le code
- **Bank** : la ligne peut être masquée, et le réel passé en saisie manuelle
- **Data Template** : type d’entrée `Firm` à la place de l’ancien libellé ; mapping type → ligne vide par défaut (les affectations vivent dans le profil)
- **Soldes** : alias de colonnes nominatifs retirés (N26FR / N26DE uniquement)

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.12-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.12-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.12-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.12-linux-x64.AppImage` |

[Télécharger v1.0.12](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.12)

---

# Chamaccounts v1.0.11

Contrôle d’affectation des types sur le budget annuel, et totaux du tableau mensuel alignés sur les types réellement présents.

### Changements par rapport à v1.0.10
- **Budget annuel** : bloc « Affectation des types » entre la feuille de bilan et les mouvements par mois — visualisation type → ligne, alerte si un type avec un montant n’est rattaché à aucune ligne du bilan
- **Mouvements par type** : les lignes TOTAL SORTIES / TOTAL ENTRÉES s’affichent après le dernier type de sortie ou d’entrée, plus seulement après Transport / LGV

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.11-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.11-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.11-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.11-linux-x64.AppImage` |

[Télécharger v1.0.11](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.11)

---

# Chamaccounts v1.0.10

Colonne Account retirée de `Support_data.csv` ; menu latéral replié réouvrable d’un clic.

### Changements par rapport à v1.0.9
- **Soutien** : la colonne Account n’est plus dans `Support_data.csv` (elle reste uniquement sur les transactions)
- **Import soutien** : plus de mapping Account ; l’écriture CSV ne réintroduit pas la colonne
- **Menu latéral** : en mode replié, l’icône d’info rouvre le menu

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.10-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.10-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.10-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.10-linux-x64.AppImage` |

[Télécharger v1.0.10](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.10)

---

# Chamaccounts v1.0.9

Conservation des données reconnues et des feuilles de bilan à la fermeture de la fenêtre.

### Changements par rapport à v1.0.8
- **Persistance** : fermer la fenêtre enregistre les réglages (données reconnues, feuilles de bilan) avant de quitter
- **Réouverture** : le localStorage déjà présent n’est plus écrasé par un ancien snapshot CSV
- **Budget annuel** : la structure du bilan est bien écrite sur disque en quittant la page, sans attendre le délai de 400 ms

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.9-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.9-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.9-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.9-linux-x64.AppImage` |

[Télécharger v1.0.9](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.9)

---

# Chamaccounts v1.0.7

Assistant d’import pour le soutien, affichage multi-devises, sous-totaux par projet, et budget annuel avec structure de bilan par année.

### Changements par rapport à v1.0.6
- **Soutien — import** : assistant de préparation (collage CSV, mapping des colonnes, prévisualisation, exclusions)
- **Soutien — affichage** : devise d’affichage GBP / EUR / CHF, sous-totaux par projet, suggestions à la saisie
- **Budget annuel** : structure du bilan (actif / passif) propre à chaque année, avec migration depuis l’ancienne clé globale
- **Tableau de bord** : plage de dates alignée sur soldes et transactions ; slider de période plus stable lors des mises à jour

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.7-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.7-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.7-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.7-linux-x64.AppImage` |

[Télécharger v1.0.7](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.7)

---

# Chamaccounts v1.0.6

Visite guidée intégrée, profil de démonstration **Data Template** et informations utiles dans le menu latéral.

### Changements par rapport à v1.0.5
- **Visite guidée** : parcours en 15 étapes (navigation, Réglages, format des données, pages métier) avec surlignage des zones et fiches centrées
- **Profil Data Template** : données fictives préinstallées pour la démo ; bascule automatique pendant la visite, puis retour au profil précédent
- **Menu latéral** : nom de l’app, profil actif, version installée, bouton pour relancer la visite
- **Mode édition (transactions)** : le tri ne se réapplique plus à chaque frappe (lignes stables pendant la saisie)

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.6-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.6-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.6-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.6-linux-x64.AppImage` |

[Télécharger v1.0.6](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.6)

---

# Chamaccounts v1.0.5

Correction du filtre de recherche en mode édition sur le tableau des transactions.

### Changements par rapport à v1.0.4
- **Mode édition (transactions)** : le filtre de la barre de recherche ne se réapplique plus à chaque frappe ; les lignes restent visibles pendant la saisie
- Le tableau se met à jour après **enregistrement** ou lors d’un **changement du filtre** (texte ou colonne)

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.5-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.5-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.5-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.5-linux-x64.AppImage` |

[Télécharger v1.0.5](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.5)

---

# Chamaccounts v1.0.4

Colonnes redimensionnables en mode édition pour une meilleure lisibilité des tableaux.

### Changements par rapport à v1.0.3
- **Mode édition** : glisser le bord droit d’un en-tête pour ajuster la largeur des colonnes (Transactions, Soldes, Comptabilité mensuelle)
- Largeurs mémorisées entre les sessions (localStorage)
- Bouton « Réinitialiser les largeurs de colonnes » lorsque des tailles personnalisées sont actives

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.4-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.4-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.4-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.4-linux-x64.AppImage` |

[Télécharger v1.0.4](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.4)

---

# Chamaccounts v1.0.3

Profils de données desktop : dossier externe par profil, réglages (`AppState/`) attachés au profil, export/import ZIP portable.

### Changements par rapport à v1.0.2
- **Profils de données** : choix d’un dossier externe par profil (transactions, soldes, soutien, réglages)
- **Assistant de premier lancement** pour configurer ou migrer un dossier existant
- **AppState par profil** : snapshot CSV dans le dossier du profil, partition Electron dédiée, sync au démarrage et à la fermeture
- **Export / import projet (ZIP)** : archive complète du profil actif (CSV + `AppState/`) ; rappel d’exporter avant import
- Scripts CLI : résolution du dossier de données via `--data-root`, `CHAMACCOUNTS_DATA_ROOT` ou profil actif

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.3-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.3-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.3-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.3-linux-x64.AppImage` |

[Télécharger v1.0.3](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.3)

---

# Chamaccounts v1.0.1

Release recommandée : dépôt open source **sans données personnelles**, installateurs construits à partir de **`data-template/`** (CSV vierges, en-têtes seuls).

### Changements par rapport à v1.0.0
- Suppression de l’historique Git contenant le dossier `data/` (données de dev)
- Empaquetage release : uniquement `data-template/` copié en `data/` en CI
- **Paramètres** : comptes, types d’entrées et de sorties vides par défaut (configuration utilisateur)

### Installation

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.1-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.1-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.1-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.1-linux-x64.AppImage` |

[Télécharger v1.0.1](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.1)

---

# Chamaccounts v1.0.0

Première version publique de **Chamaccounts**, application de comptabilité multi-plateforme (Windows, macOS, Linux) pour le suivi des transactions, des soldes de comptes, de la comptabilité mensuelle et du budget annuel.

---

## Fonctionnalités principales

### Import et données
- Assistant d’import **transactions** (mapping CSV, fusion, rapports de merge)
- Assistant d’import **soldes de comptes**
- Détection d’**anomalies** avec rapports et exceptions configurables
- Données centralisées sous `data/` (transactions, soldes, soutien, état applicatif)

### Tableau de bord
- Graphiques des soldes et des mouvements (courbes, camemberts, barres, synthèse annuelle)
- Filtres par période et affichage en **GBP**, **EUR** ou **CHF**
- Taux de change EUR/CHF vers GBP (manuel ou cours en direct)

### Pages métier
- **Tableau des transactions** — consultation et édition des données consolidées
- **Soldes des comptes** — historique par compte
- **Comptabilité mensuelle**
- **Budget annuel**
- **Soutien** — lignes dédiées hors import transactions

### Réglages et portabilité
- Comptes reconnus, projets, types d’entrées et de sorties
- Export / import du projet en **ZIP** (`data/` + préférences)
- **Mises à jour** via GitHub Releases (`electron-updater`)

---

## Installation

Téléchargez les installateurs dans [GitHub Releases](https://github.com/charliedrumcraft/Chamaccounts/releases/tag/v1.0.0).

| Plateforme | Fichier |
|------------|---------|
| Windows 10/11 (64-bit) | `Chamaccounts-1.0.0-win-x64.exe` |
| macOS Intel | `Chamaccounts-1.0.0-mac-x64.dmg` |
| macOS Apple Silicon | `Chamaccounts-1.0.0-mac-arm64.dmg` |
| Linux (AppImage) | `Chamaccounts-1.0.0-linux-x64.AppImage` |

### Premiers pas

1. Installez et lancez Chamaccounts
2. Configurez comptes, types et taux dans **Réglages**
3. Importez vos CSV depuis **Tableau des transactions** ou **Soldes des comptes**
4. Consultez le **Tableau de bord**

---

## Développement et CI

- Build local : `npm run build:win` / `build:mac` / `build:linux`
- Publication : pousser le tag `v1.0.0` déclenche le workflow `.github/workflows/release.yml` (builds Mac, Windows, Linux + publication GitHub)

---

## Licence

MIT — voir [LICENSE](LICENSE).

---

## Notes

> Signalez les problèmes via les [issues GitHub](https://github.com/charliedrumcraft/Chamaccounts/issues).

> Sous Linux, les données utilisateur sont stockées dans le répertoire de configuration Electron de l’application.
