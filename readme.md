# Tutoriel pour nouveau membres de l'équip :

## Pré-requis en local :

- Laragon / Xamp (système d'hébergement en local de site pour les tests)
- VScode (ou tout autre utilitaire de code)
- Dossier local lié à github*
- SupaBase*

---

## Setup le dossier Github* :

1. `git init`
2. `git clone https://git.s11.fr/25lestunff/competences`
3. `git remote add origin https://git.s11.fr/25lestunff/competences.git`
4. `git fetch origin`
5. `git pull`

Une fois cela fais, on a un dossier avec tout le code du site.

---

## Démarrer l'application en local :

**Version de Node requise :** `^22.18.0` ou `>=24.12.0` (champ `engines` du `package.json`). Vérifier avec `node -v`.

1. `npm install` (installe les dépendances à partir du `package-lock.json`)
2. Créer le fichier `.env` avec `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`
3. `npm run dev` puis ouvrir http://localhost:5173/
4. `npm run build` pour compiler le site dans `dist/`

Au démarrage, la console doit afficher `Local: http://localhost:5173/` et `Network: use --host to expose` : le serveur de développement n'est accessible que depuis sa propre machine.

> **Sécurité :** ne pas lancer le serveur de développement avec `--host` et ne pas ajouter `server.host` dans `vite.config.js`. Exposer le serveur Vite au réseau rend le projet vulnérable (avis GHSA-p4f5-76q4-ffq7, Vite ≤ 8.3.6). Le projet utilise Vite `^8.4.2`, version corrigée.
>
> Avant de mettre à jour une dépendance (`npm install ...`), arrêter `npm run dev` : sinon Windows bloque le remplacement des fichiers en cours d'utilisation (erreur `EPERM`).

---

## Setup Supabase* 
*(Documentation faite par Hugo)*

### Mettre à jour le système :

```bash
sh update.sh
```

### Installer docker : 
[[installer docker|Comment installer docker]]

### Installer Git :

```bash
apt install git-all
```

### Installer supabase :

```bash
cd /srv
git clone --depth 1 https://github.com/supabase/supabase  
mkdir supabase-project

cp -rf supabase/docker/* supabase-project
cp supabase/docker/.env.example supabase-project/.env
```

### Télécharger les dépendances supabase :

```bash
cd supabase-project
docker compose pull
```

- **Nom d'utilisateur de base :** supabase 
- **Mot de passe de base :** choisir une valeur forte et la conserver hors du dépôt.

> **Source :** https://zap-hosting.com/guides/fr/docs/vserver-linux-supabase/  
> **Source :** https://supabase.com/docs/guides/self-hosting/docker#configuring-and-securing-supabase

### Configurer supabase :

```bash
sh utils/generate-keys.sh
sh utils/add-new-auth-keys.sh --update-env
```

Vérifier que toutes ces lignes sont bien dans le `docker-compose.yml` :

```yaml
auth:
  environment:
    # JSON array of signing JWKs (EC private + legacy symmetric)
    GOTRUE_JWT_KEYS: ${JWT_KEYS:-[]}

rest:
  environment:
    # PostgREST accepts a plain-text symmetric secret, a single JWK, or a JWKS.
    PGRST_JWT_SECRET: ${JWT_JWKS:-${JWT_SECRET}}

realtime:
  environment:
    # JWKS for token verification (EC public + legacy symmetric)
    API_JWT_JWKS: ${JWT_JWKS:-{"keys":[]}}

storage:
  environment:
    # JWKS for token verification (EC public + legacy symmetric)
    JWT_JWKS: ${JWT_JWKS:-{"keys":[]}}

functions:
  environment:
    # JWKS for token verification (EC public + legacy symmetric).
    SUPABASE_JWKS: ${JWT_JWKS:-{"keys":[]}}
```

### Démarrer supabase :

```bash
sh run.sh start
docker ps
```

Le mdp aura changé, il est possible de le voir avec :

```bash
sh run.sh secrets
```

---

## Installer la base de données

Le schéma actuellement utilisé en production n'est pas fourni sous forme de migrations
dans ce dépôt. Ne copiez pas de dump contenant des données métier ou des identifiants
dans un dépôt, un ticket ou un canal de discussion. Pour obtenir une référence contrôlée
des tables, contraintes, rôles, politiques RLS, privilèges et RPC, suivez la procédure
« Référence Supabase » ci-dessous.

---


## Explications de l'application

### Sommaire

1. [Technologies utilisées](#technologies-utilisées)
2. [Schéma de l'architecture](#schéma-de-larchitecture)
3. [Organisation des fichiers](#organisation-des-fichiers)
4. [Construction de l'affichage : de index.html à la page](#construction-de-laffichage--de-indexhtml-à-la-page)
5. [Le routage](#le-routage)
6. [Fonctionnement d'un fichier .vue et récupération des données](#fonctionnement-dun-fichier-vue-et-récupération-des-données)
7. [Base de données : tables et fonctions RPC](#base-de-données--tables-et-fonctions-rpc)
8. [Points d'attention](#points-dattention)

> Les schémas de ce document sont écrits en **Mermaid** : Gitea et VS Code (avec l'extension *Markdown Preview Mermaid Support*) les affichent directement sous forme de diagrammes.

---

### Technologies utilisées

| Technologie | Rôle dans le projet |
|---|---|
| **Vue.js 3** | Framework front-end. Chaque écran est un composant `.vue` écrit avec `<script setup>` (Composition API). |
| **Vue Router** | Gère la navigation entre les pages sans recharger le site (SPA : *Single Page Application*). |
| **Node.js / npm** | Environnement de développement : installation des dépendances (`npm install`), serveur de développement et compilation du site (via Vite). |
| **Supabase** (auto-hébergé, Docker) | Back-end complet : authentification (GoTrue), API REST générée automatiquement sur la base (PostgREST), base PostgreSQL. |
| **supabase-js** | Bibliothèque JavaScript utilisée par le front pour parler à Supabase. |
| **Zod** | Validation des formulaires avant tout envoi à la base (`src/schemas/`). |
| **Chart.js** | Graphiques du tableau de bord collaborateur. |
| **jsPDF** | Génération du portfolio PDF côté navigateur. |
| **Charte « Socle »** | Feuille de style maison (`src/assets/socle.css`) : toutes les classes `sc-...` et les variables `--sc-...`. |

---

### Schéma de l'architecture

L'application est une **SPA** : le serveur web ne fait que livrer les fichiers compilés (HTML, JS, CSS). Toute la logique d'affichage tourne **dans le navigateur**, qui interroge ensuite **directement Supabase** pour l'authentification et les données.

```mermaid
flowchart LR
    DEV["Développeur<br/>VS Code + Node.js"] -- "git push" --> GITEA["Gitea<br/>dépôt competences"]
    GITEA -- "pull automatique<br/>branche main" --> WEB["Serveur web<br/>fichiers compilés du site"]

    subgraph NAV["Navigateur de l'utilisateur"]
        APP["Application Vue.js<br/>Vue Router + supabase-js"]
        COOKIE[("Cookie de session<br/>jeton JWT")]
        APP <--> COOKIE
    end

    WEB -- "index.html + JS + CSS" --> APP

    subgraph SUPA["Supabase auto-hébergé (Docker)"]
        KONG["Kong<br/>passerelle API :8000"]
        AUTH["GoTrue<br/>authentification"]
        REST["PostgREST<br/>API REST + RPC"]
        DB[("PostgreSQL<br/>tables + fonctions + RLS")]
        KONG --> AUTH
        KONG --> REST
        AUTH --> DB
        REST --> DB
    end

    APP -- "connexion / session<br/>/auth/v1" --> KONG
    APP -- "requêtes de données<br/>/rest/v1" --> KONG
```

**Lecture du schéma :**

1. Le code est poussé sur **Gitea** ; le serveur web récupère automatiquement la branche `main`.
2. L'utilisateur ouvre le site : le serveur lui envoie `index.html` et les scripts.
3. L'application Vue s'exécute dans le navigateur. À la connexion, elle demande un **jeton JWT** à GoTrue et le garde dans un **cookie** (`src/lib/cookieStorage.js`).
4. Chaque page interroge ensuite **PostgREST** avec ce jeton. PostgreSQL applique ses règles de sécurité (**RLS**, *Row Level Security*) selon l'utilisateur et son rôle.

> Les URL et la clé publique de Supabase sont lues dans le fichier `.env` du projet : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.

---

### Organisation des fichiers

```
competences/
├── index.html                  ← premier fichier chargé par le navigateur
└── src/
    ├── main.js                 ← point d'entrée JavaScript
    ├── App.vue                 ← composant racine (squelette de toutes les pages)
    ├── router/
    │   └── index.js            ← liste des routes + garde de navigation
    ├── lib/
    │   ├── supabase.js         ← client Supabase partagé par tout le site
    │   └── cookieStorage.js    ← stockage de la session dans un cookie
    ├── assets/
    │   ├── socle.css           ← charte graphique Socle
    │   ├── svg.js              ← icônes SVG en texte (pages RH)
    │   └── logo_SC.png
    ├── components/             ← composants réutilisables ou pages "simples"
    │   ├── IconesSprite.vue    ← toutes les icônes SVG (chargé une seule fois)
    │   ├── Icone.vue           ← affiche une icône du sprite
    │   ├── MenuPrincipal.vue   ← barre de navigation du haut
    │   ├── RhNavBar.vue        ← bandeau fil d'Ariane des pages RH
    │   ├── Dashboard.vue       ← accueil collaborateur
    │   ├── Competences.vue     ← référentiel des compétences
    │   └── Profil.vue          ← modification du profil
    ├── views/                  ← pages complètes, rangées par espace
    │   ├── auth/LoginView.vue
    │   ├── SuiviCompetence.vue
    │   ├── Realisations/
    │   │   ├── Realisations.vue          ← liste + suppression + export PDF
    │   │   ├── FormulaireRealisation.vue ← création
    │   │   ├── voirRealisation.vue       ← détail
    │   │   └── modifierRealisation.vue   ← modification
    │   └── rh-dashboard/
    │       ├── Dashboard.vue        ← tableau de bord RH
    │       ├── Collaborateurs.vue   ← liste des collaborateurs
    │       ├── Portfolio.vue        ← portfolio d'un collaborateur
    │       └── NewCollaborateur.vue ← création d'un compte
    ├── schemas/                ← schémas de validation Zod
    │   ├── AuthSchemas.js · RealisationSchemas.js
    │   └── CollaborateurSchemas.js · ProfilSchemas.js
    └── services/
        └── utilisateurService.js ← lecture / mise à jour du profil
```

**Convention :** `components/` regroupe les briques réutilisables (`Icone`, `MenuPrincipal`, `RhNavBar`) et quelques pages historiques ; `views/` contient les pages complètes affichées par le routeur.

> Dans les `import`, `@/` est un raccourci vers le dossier `src/` (configuré dans `vite.config.js`). `@/lib/supabase` et `../lib/supabase` désignent donc le même fichier.

---

### Construction de l'affichage : de index.html à la page

#### Étapes de chargement

1. **`index.html`**: le navigateur reçoit une page presque vide. Elle charge les polices Google (Bricolage Grotesque, IBM Plex) et contient seulement `<div id="app"></div>` et le script `/src/main.js`.
2. **`src/main.js`**: crée l'application Vue à partir de `App.vue`, importe la charte `socle.css`, branche le routeur (`app.use(router)`), puis **monte** l'application dans `#app`.
3. **`src/App.vue`**: c'est le squelette commun à toutes les pages :
   - `<IconesSprite />` injecte une seule fois toutes les icônes SVG (invisibles) ;
   - si la page n'est **pas** la page de connexion : `<MenuPrincipal />` en haut, puis `<RouterView />` dans un `<main>` ;
   - sur la page de connexion : uniquement `<RouterView />`.
4. **`<RouterView />`**: emplacement vide que Vue Router remplit avec le composant correspondant à l'URL (voir [Le routage](#le-routage)).
5. **La page** (ex. `Realisations.vue`) affiche son contenu et inclut à son tour de petits composants (`<Icone>`, `<RhNavBar>`…).

#### Schéma d'inclusion des fichiers

```mermaid
flowchart TD
    HTML["index.html<br/>div id=app"] -->|"script type=module"| MAIN["src/main.js"]
    MAIN -->|"import"| CSS["assets/socle.css"]
    MAIN -->|"app.use"| ROUTER["router/index.js"]
    MAIN -->|"createApp + mount #app"| APP["App.vue"]

    APP --> SPRITE["IconesSprite.vue<br/>symboles SVG"]
    APP -->|"sauf page login"| MENU["MenuPrincipal.vue"]
    APP --> RV{{"RouterView"}}

    MENU --> ICO1["Icone.vue"]
    MENU --> LOGO["assets/logo_SC.png"]

    ROUTER -.->|"choisit le composant<br/>selon l'URL"| RV

    RV --> LOGIN["auth/LoginView.vue"]
    RV --> COLLAB["Pages collaborateur<br/>Dashboard · Competences · SuiviCompetence<br/>Realisations · Formulaire · voir · modifier · Profil"]
    RV --> RH["Pages RH<br/>rh-dashboard/Dashboard · Collaborateurs<br/>Portfolio · NewCollaborateur"]

    COLLAB --> ICO2["Icone.vue"]
    LOGIN --> ICO2
    RH --> NAVRH["RhNavBar.vue"]
    RH --> ICO2
    RH --> SVG["assets/svg.js"]

    ICO1 -.->|"use href=#i-nom"| SPRITE
    ICO2 -.->|"use href=#i-nom"| SPRITE
```

**Le système d'icônes :** `IconesSprite.vue` déclare chaque icône sous forme de `<symbol id="i-nom">`. Le composant `Icone.vue` ne dessine rien lui-même : il affiche `<use href="#i-nom">`, c'est-à-dire une **référence** vers le symbole déjà présent dans la page. C'est pourquoi le sprite doit être inclus une seule fois, dans `App.vue`. Pour ajouter une icône, on ajoute un `<symbol>` dans `IconesSprite.vue` puis on l'utilise avec `<Icone nom="..." />`.

#### Exemple concret : affichage de `/collaborateur/realisations`

```
index.html
└── main.js  (+ socle.css, + router)
    └── App.vue
        ├── IconesSprite.vue
        ├── MenuPrincipal.vue
        │   └── Icone.vue (×n)
        └── <main> RouterView
            └── views/Realisations/Realisations.vue
                ├── Icone.vue (plus, fleche, crayon, corbeille…)
                └── RouterLink → voirRealisation / modifierRealisation / FormulaireRealisation
```

---

### Le routage

#### Méthode utilisée

Le site utilise **Vue Router** en mode **historique HTML5** (`createWebHistory()`, dans `src/router/index.js`) :

- les URL sont « propres » (`/collaborateur/realisations`, sans `#`) ;
- changer de page **ne recharge pas** le site : Vue Router remplace seulement le composant affiché dans `<RouterView />` ;
- comme les URL n'existent pas vraiment sur le serveur, celui-ci doit **renvoyer `index.html` pour toutes les adresses** (ex. avec nginx : `try_files $uri $uri/ /index.html;`). Sinon, actualiser une page autre que `/` donne une erreur 404.

#### Déclaration d'une route

Chaque route est un objet dans le tableau `routes` :

```js
{
  path: '/collaborateur/realisation/:id',   // URL (":id" = paramètre variable)
  name: 'voir-realisation',                  // nom utilisé dans les liens
  component: VoirRealisation,                // composant affiché dans RouterView
  meta: {
    requiresAuth: true,                      // il faut être connecté
    roles: ['collaborateur']                 // rôles autorisés
  }
}
```

| Champ `meta` | Effet |
|---|---|
| `requiresAuth: true` | Sans session, redirection vers `/login`. |
| `roles: [...]` | Seuls les rôles listés y accèdent ; les autres sont renvoyés vers leur accueil. |
| `guestOnly: true` | Réservé aux visiteurs non connectés (page de login) ; un utilisateur connecté est renvoyé vers son accueil. |

#### Tableau des routes

| URL | Nom | Composant | Accès |
|---|---|---|---|
| `/` | — | redirige vers `/login` | tous |
| `/login` | `login` | `views/auth/LoginView.vue` | non connecté |
| `/collaborateur` | `collaborateur-dashboard` | `components/Dashboard.vue` | collaborateur |
| `/competences` | `competences` | `components/Competences.vue` | connecté |
| `/collaborateur/realisations` | `realisations` | `views/Realisations/Realisations.vue` | collaborateur |
| `/collaborateur/newrealisations` | `newrealisations` | `views/Realisations/FormulaireRealisation.vue` | collaborateur |
| `/collaborateur/realisation/:id` | `voir-realisation` | `views/Realisations/voirRealisation.vue` | collaborateur |
| `/collaborateur/realisation/:id/modifier` | `modifier-realisation` | `views/Realisations/modifierRealisation.vue` | collaborateur |
| `/collaborateur/SuiviCompetence` | `SuiviCompetence` | `views/SuiviCompetence.vue` | collaborateur |
| `/rh` | `rh-dashboard` | `views/rh-dashboard/Dashboard.vue` | rh |
| `/rh/collaborateur` | `rh-collaborateurs` | `views/rh-dashboard/Collaborateurs.vue` | rh |
| `/rh/collaborateur/:id` | `rh-portfolio` | `views/rh-dashboard/Portfolio.vue` | rh |
| `/rh/newcollaborateur` | `rh-new-collaborateur` | `views/rh-dashboard/NewCollaborateur.vue` | rh |
| `/profil` | `profil` | `components/Profil.vue` | connecté |

#### Les rôles

Le code client attend que `session.user.role` vaille `collaborateur` ou `rh` et que
`finaliser_role_collaborateur` attribue `collaborateur` lors d'une création par le RH.
Le stockage effectif et les privilèges associés doivent être confirmés sur l'instance
avec la procédure de référence Supabase ci-dessous ; le routeur ne les garantit pas.

| Rôle | Page d'accueil |
|---|---|
| `collaborateur` | `/collaborateur` |
| `rh` | `/rh` |

#### Le garde de navigation (`router.beforeEach`)

Avant **chaque** changement de page, le routeur exécute une fonction de contrôle :

```mermaid
flowchart TD
    A["Clic sur un lien<br/>ou saisie d'une URL"] --> B["router.beforeEach"]
    B --> C["supabase.auth.getSession<br/>lit le cookie de session"]
    C --> D{"Route guestOnly<br/>et déjà connecté ?"}
    D -- oui --> H1["Redirection vers l'accueil du rôle"]
    D -- non --> E{"requiresAuth<br/>et pas de session ?"}
    E -- oui --> L["Redirection vers /login"]
    E -- non --> F{"meta.roles défini<br/>et rôle absent ?"}
    F -- oui --> H2["Accueil du rôle<br/>ou /login si rôle inconnu"]
    F -- non --> OK["Navigation acceptée :<br/>le composant s'affiche dans RouterView"]
```

#### Naviguer dans le code

Trois façons de changer de page :

```vue
<!-- 1. Lien par chemin -->
<RouterLink to="/collaborateur/newrealisations">Nouvelle réalisation</RouterLink>

<!-- 2. Lien par nom de route + paramètre (recommandé : ne casse pas si l'URL change) -->
<RouterLink :to="{ name: 'voir-realisation', params: { id: realisation.id_situation } }">Voir</RouterLink>
```

```js
// 3. Dans le script, après une action (connexion, enregistrement…)
const router = useRouter()
await router.push({ name: 'voir-realisation', params: { id: 12 } })
```

Pour **lire** l'URL actuelle (par exemple le paramètre `:id`) :

```js
const route = useRoute()
const id = route.params.id   // "12" pour /collaborateur/realisation/12
```

`Portfolio.vue` surveille `route.params.id` avec un `watch` : si l'on passe d'un collaborateur à un autre, Vue réutilise le même composant et les données sont simplement rechargées.

#### Le menu

`MenuPrincipal.vue` construit ses liens à partir de l'objet `LIENS_PAR_ROLE` : pour ajouter une page au menu, il suffit d'ajouter une ligne dans la liste du rôle concerné (en plus de la route dans `router/index.js`). Le menu lit le rôle de la même façon que le garde (`session.user.role`) et se met à jour à chaque connexion ou déconnexion grâce à `supabase.auth.onAuthStateChange`. Selon la largeur de l'écran, les liens en trop passent dans un panneau « Plus » ; sur téléphone, le menu devient une barre d'onglets en bas.

---

### Fonctionnement d'un fichier .vue et récupération des données

#### Structure d'un composant

Chaque fichier `.vue` contient jusqu'à trois blocs :

```vue
<script setup>
// 1. LOGIQUE : imports, données, fonctions, appels à Supabase
</script>

<template>
  <!-- 2. AFFICHAGE : HTML enrichi par Vue (v-if, v-for, {{ }}, @click…) -->
</template>

<style scoped>
/* 3. STYLE propre à ce composant uniquement (optionnel) */
</style>
```

La plupart des pages se contentent des classes de la charte Socle (`sc-carte`, `sc-btn`, `sc-tableau`…) et n'ont pas ou peu de bloc `<style>`.

#### Les imports : d'où vient chaque information

```mermaid
flowchart LR
    PAGE["Page .vue<br/>ex. voirRealisation.vue"]

    PAGE -->|"import { ref, computed, onMounted }"| VUE["vue<br/>réactivité"]
    PAGE -->|"import { useRoute, useRouter }"| VR["vue-router<br/>URL + navigation"]
    PAGE -->|"import { supabase }"| LIB["lib/supabase.js"]
    PAGE -->|"import Icone"| ICO["components/Icone.vue"]
    PAGE -->|"import realisationSchema"| ZOD["schemas/*.js<br/>validation Zod"]
    PAGE -.->|"Profil.vue uniquement"| SRV["services/utilisateurService.js"]

    LIB -->|"import"| CK["lib/cookieStorage.js"]
    LIB -->|"import.meta.env"| ENV[".env<br/>URL + clé anon"]
    SRV --> LIB
    LIB <-->|"HTTP + jeton JWT"| SB[("Supabase")]
```

- **`lib/supabase.js`** crée **un seul client Supabase** pour tout le site. Toutes les pages l'importent : elles partagent donc la même session.
- **`lib/cookieStorage.js`** indique à Supabase où garder la session : dans un **cookie** (`Max-Age=3600`, soit 1 h, renouvelé automatiquement par `autoRefreshToken`).
- **`schemas/`** contient les règles de validation des formulaires (champs obligatoires, longueur du mot de passe…).
- **`services/utilisateurService.js`** regroupe la lecture et la mise à jour du profil, utilisées par `Profil.vue`.

#### Cycle de vie d'une page : exemple de `voirRealisation.vue`

```mermaid
sequenceDiagram
    autonumber
    participant RV as RouterView
    participant P as voirRealisation.vue
    participant S as lib/supabase.js
    participant API as Supabase (PostgREST)
    participant DB as PostgreSQL

    RV->>P: crée le composant (URL /collaborateur/realisation/12)
    Note over P: refs initialisées :<br/>realisation = null, chargement = true<br/>→ le template affiche "Chargement…"
    P->>S: onMounted → supabase.auth.getUser()
    S-->>P: utilisateur connecté (lu via le cookie)
    P->>S: from('situation').select('*').eq('id_situation', 12).eq('id_utilisateur', moi)
    S->>API: GET /rest/v1/situation?... + jeton JWT
    API->>DB: SELECT avec règles RLS
    DB-->>P: ligne de la réalisation
    P->>S: from('valider').select('id_competence').eq('id_situation', 12)
    S-->>P: liste des compétences liées
    P->>S: from('competence').in(ids) puis from('categorie')
    S-->>P: compétences + catégories
    Note over P: realisation.value = ...<br/>chargement.value = false
    P-->>RV: Vue met à jour le template automatiquement
```

Toutes les pages suivent ce même schéma :

1. **Déclarer les données réactives** avec `ref()` (ex. `const realisations = ref([])`, `const chargement = ref(true)`).
2. **Charger les données dans `onMounted()`**, c'est-à-dire juste après l'affichage du composant.
3. **Vérifier l'utilisateur** avec `supabase.auth.getUser()` pour filtrer les données sur son identifiant.
4. **Interroger Supabase**, puis ranger le résultat dans les `ref` : `realisations.value = data`.
5. **Le template se met à jour tout seul** : Vue détecte le changement de la `ref` et réaffiche les parties concernées (`v-if="chargement"`, `v-for="r in realisations"`…).
6. Les données **dérivées** (filtres, tris, recherche) sont calculées avec `computed()` et se recalculent dès qu'une donnée source change (ex. `competencesFiltrees` dans les formulaires).

#### Les deux façons d'interroger Supabase

**a) Requête directe sur une table (query builder)**, pour les opérations simples :

```js
// Lire
const { data, error } = await supabase
  .from('situation')
  .select('*')
  .eq('id_utilisateur', authData.user.id)

// Créer
await supabase.from('situation').insert([{ nom, description, ... }]).select()

// Modifier
await supabase.from('situation').update({ nom }).eq('id_situation', id)

// Supprimer
await supabase.from('valider').delete().eq('id_situation', id)
```

On peut aussi faire des **jointures** grâce aux clés étrangères, comme dans `SuiviCompetence.vue` :

```js
supabase.from('competence')
  .select('id_competence, code, nom, valider!inner(situation!inner(id_utilisateur))')
  .eq('valider.situation.id_utilisateur', authData.user.id)
```

**b) Appel d'une fonction PostgreSQL (RPC)**, pour les calculs complexes ou les données réservées au RH :

```js
const { data, error } = await supabase.rpc('get_collaborator_profile', { p_user_id: id })
```

La fonction s'exécute **dans la base** et renvoie le résultat déjà calculé (statistiques, comptages, jointures sur `auth.users`…). C'est la méthode utilisée par toutes les pages RH et par l'export PDF.

Chaque appel renvoie `{ data, error }` : on vérifie toujours `error` avant d'utiliser `data`, puis on affiche un message dans un bloc `sc-alerte sc-alerte--erreur`.

#### Communication entre composants : les props

Un composant parent transmet des informations à un composant enfant par des **attributs** (props), déclarés dans l'enfant avec `defineProps` :

```vue
<!-- Icone.vue (enfant) -->
<script setup>
defineProps({
  nom:    { type: String, required: true },
  taille: { type: String, default: '' }
})
</script>
```

```vue
<!-- Dans une page (parent) -->
<Icone nom="fleche" taille="petite" />
<RhNavBar title="Liste des collaborateurs" />
```

Il n'y a pas de magasin de données global (Pinia/Vuex) : chaque page récupère elle-même ses données auprès de Supabase, et la seule information partagée est la **session**, conservée par le client Supabase.

#### Cas particulier : la création de compte par le RH

`NewCollaborateur.vue` crée un **second client Supabase** sans persistance de session (`persistSession: false`). Sans cela, `signUp` connecterait automatiquement le nouveau compte et **déconnecterait le RH**. Le client principal appelle `finaliser_role_collaborateur`; la RPC vérifie le rôle RH côté serveur et accepte une relance idempotente du même compte. Si la finalisation échoue, l'identifiant du compte est conservé dans `sessionStorage` pour que la page propose une reprise sans nouvel appel `signUp`. La confirmation d'adresse est affichée selon `email_confirmed_at` retourné par Auth.

La migration révoque aussi l'exécution de l'ancienne RPC
`definir_role_collaborateur(uuid)` pour les rôles publics/non-RH, afin qu'elle ne
contourne pas la vérification du nouvel endpoint.

#### Cas particulier : l'export PDF

Dans `Realisations.vue`, le bouton « Exporter en PDF » appelle la RPC `export_portfolio`, qui renvoie en un seul JSON les catégories, les compétences et les réalisations du collaborateur. Le PDF est ensuite dessiné **dans le navigateur** avec jsPDF (chargé seulement au moment du clic, avec `import('jspdf')`), sous la forme d'une matrice réalisations × compétences. La police DejaVu Sans est intégrée pour conserver les accents.

---

### Base de données : tables et fonctions RPC

> Cette section décrit les appels détectés dans le code client, pas une preuve de l'état
> déployé. Les définitions, contraintes et droits effectifs sont à relever sur
> l'environnement Supabase autorisé avec [`supabase/reference.sql`](./supabase/reference.sql).

#### Tables utilisées par le front

```mermaid
erDiagram
    CATEGORIE ||--o{ CATEGORIE : "id_categorie1 = bloc parent"
    CATEGORIE ||--o{ COMPETENCE : contient
    COMPETENCE ||--o{ VALIDER : "est validée par"
    SITUATION ||--o{ VALIDER : "valide"
    AUTH_USERS ||--o{ SITUATION : "réalise"

    CATEGORIE {
        int id_categorie
        string code
        string nom
        int id_categorie1 "null = bloc"
    }
    COMPETENCE {
        int id_competence
        string code
        string nom
        int id_categorie
    }
    SITUATION {
        int id_situation
        string nom
        string description
        date date_debut
        date date_fin
        string type "Professionnelle / Personnelle"
        string source
        uuid id_utilisateur
    }
    VALIDER {
        int id_situation
        int id_competence
    }
    AUTH_USERS {
        uuid id
        string email
        string role "collaborateur / rh"
    }
```

Ce diagramme est une représentation du modèle attendu par le code client ; il ne remplace
pas l'inventaire des colonnes et contraintes relevé dans l'instance autorisée.

- **`categorie`** est hiérarchique : une ligne avec `id_categorie1 = null` est un **bloc** ; sinon c'est une **sous-catégorie** rattachée au bloc `id_categorie1`.
- Une **réalisation** est stockée dans la table **`situation`**.
- **`valider`** est la table de liaison *plusieurs-à-plusieurs* entre réalisations et compétences.

#### Fonctions RPC appelées

| Fonction | Paramètres | Utilisée dans | Besoin fonctionnel côté front |
|---|---|---|---|
| `get_collaborators_count` | — | rh-dashboard/Dashboard | Nombre de collaborateurs |
| `get_competences_stats` | — | rh-dashboard/Dashboard | Utilisations par catégorie |
| `get_active_collaborators` | — | rh-dashboard/Dashboard | Dernières connexions |
| `get_collaborators` | — | rh-dashboard/Collaborateurs, Bilan | Liste et indicateurs collaborateurs |
| `get_collaborator_profile` | `p_user_id` | rh-dashboard/Portfolio | Profil ciblé |
| `get_collaborator_realizations` | `p_user_id` | rh-dashboard/Portfolio | Réalisations ciblées |
| `get_collaborator_competences` | `p_user_id` | Portfolio, Bilan | Couverture par catégorie |
| `get_collaborateurs_competences` | — | `services/rhService.js` | Compétences validées par collaborateur |
| `get_skills_summary` | — | rh-dashboard/Bilan, Synthese | Synthèse globale |
| `creer_realisation_atomique` | `p_nom`, `p_description`, `p_date_debut`, `p_date_fin`, `p_type`, `p_source`, `p_competence_ids` | FormulaireRealisation | Créer une réalisation et ses compétences atomiquement |
| `modifier_realisation_atomique` | `p_id_situation`, champs de réalisation, `p_competence_ids` | modifierRealisation | Modifier une réalisation et ses compétences atomiquement |
| `supprimer_realisation_atomique` | `p_id_situation` | Realisations | Supprimer une réalisation et ses compétences atomiquement |
| `finaliser_role_collaborateur` | `p_user_uuid` | NewCollaborateur | Attribuer le rôle `collaborateur` si le JWT est RH; succès idempotent |
| `export_portfolio` | — | Realisations | Données du portfolio PDF connecté |

Les rôles qui peuvent exécuter ces fonctions ne sont pas prouvables depuis le code
client : relever les privilèges `EXECUTE` et le contenu des fonctions dans
[`supabase/reference.sql`](./supabase/reference.sql). La vérification d'autorisation
reste celle des tests ci-dessous, pas celle du routeur.

La définition versionnée de `finaliser_role_collaborateur` est dans
[`supabase/migrations/20261210101500_finaliser_role_collaborateur.sql`](./supabase/migrations/20261210101500_finaliser_role_collaborateur.sql).
Appliquer cette migration à l'environnement Supabase avant de déployer le parcours RH.
Le test unitaire autonome se lance avec `npm run test:account-flow`; les tests de rôles
sur la base restent à lancer avec `npm run test:supabase` dans l'environnement isolé.

#### Référence Supabase et validation des accès

1. Un membre habilité exécute chaque requête de `supabase/reference.sql` dans le SQL
   Editor de l'instance concernée, ou via `psql` avec un compte en lecture du catalogue.
   Ces requêtes ne lisent aucune ligne des tables métier. Elles retournent les colonnes,
   contraintes/index, état RLS et politiques, triggers et leurs fonctions, privilèges,
   rôles/membres, signatures, définitions et droits d'exécution des RPC utilisées par le front.
2. Conserver les résultats détaillés dans l'espace documentaire à accès contrôlé de
   l'équipe. Avant toute publication, vérifier les définitions de fonction pour retirer
   les éventuels secrets codés en dur ; ne jamais versionner un dump de données ou les
   résultats non relus. Le fichier SQL versionné ici est la méthode reproductible, pas
   une affirmation que l'instance déployée a déjà été inspectée.
3. Pour les tests, démarrer une instance Supabase locale dédiée avec le CLI (initialiser
   un projet CLI si nécessaire ; ce dépôt ne fournit pas `supabase/config.toml`). Un
   membre autorisé peut en extraire uniquement le schéma applicatif dans un fichier
   privé, sans afficher ni enregistrer l'URL de connexion :

   ```powershell
   pg_dump --schema-only --no-owner --schema=public --file="C:\private\competences-schema.sql" "$env:SUPABASE_DATABASE_URL"
   psql "$env:SUPABASE_TEST_DATABASE_URL" -f "C:\private\competences-schema.sql"
   ```

   Recréer localement les rôles nécessaires d'après l'inventaire avant la restauration
   des grants. Ne pas exporter/restaurer les rôles globaux ou des données Auth. La stack
   Supabase locale fournit son propre schéma `auth`. Configurer l'instance locale pour
   confirmer automatiquement les comptes de test, créer le compte synthétique
   `rh-test@example.invalid`, puis lui attribuer le rôle `rh` dans `auth.users`. Ne jamais
   faire ces opérations sur une instance partagée ou de production.
4. Copier `.env.test.example` vers `.env.test`, puis renseigner les clés locales et les
   identifiants du compte RH synthétique. Le lanceur refuse toute URL qui ne pointe pas
   vers `localhost` ou une adresse loopback. `SUPABASE_TEST_SERVICE_ROLE_KEY` sert
   uniquement à préparer et nettoyer les fixtures locales ; ne pas la partager ni la committer.
5. Exécuter `npm run test:supabase`. Les tests créent deux comptes synthétiques via
   Auth, testent l'attribution de rôle par le RH, les accès invité/collaborateur/RH aux
   réalisations et RPC RH, l'isolation inter-collaborateurs et l'accès aux données du
   portfolio utilisées pour le PDF. Les comptes et réalisations créés sont supprimés
   après exécution. Le test transmet le résultat du RPC au même générateur PDF que
   l'application (`src/services/portfolioPdfService.js`) et vérifie le PDF produit ;
   le rendu visuel du navigateur reste à vérifier dans le parcours UI.

Les résultats attendus sont distincts : invité sans réalisation privée; chaque
collaborateur ne lit/modifie que ses réalisations; un collaborateur ne peut exécuter
les RPC RH; le RH peut exécuter ces RPC et créer des comptes collaborateurs; l'export
du collaborateur ne contient pas les données synthétiques de l'autre compte.

---

### Points d'attention

- **La sécurité réelle est dans la base, pas dans le routeur.** Le garde `beforeEach` ne fait que masquer des pages ; toute personne disposant de la clé anon peut appeler l'API directement. Ce sont les règles **RLS** et les droits des fonctions RPC qui doivent empêcher un collaborateur de lire les données d'un autre ou d'appeler les RPC RH.
- **Routes manquantes :** le sous-menu RH pointe vers `/rh/synthese`, `/rh/recherche-filtres` et `/rh/competences-attendues`, qui ne sont pas encore déclarées dans `router/index.js`.
- **`SuiviCompetence.vue`** utilise `<Icone>` sans l'importer : l'icône de l'état vide ne s'affiche pas. Il faut ajouter `import Icone from '@/components/Icone.vue'`.
- **Pages RH :** `MenuPrincipal` est déjà affiché par `App.vue` ; `RhNavBar` y ajoute un fil d'Ariane, mais sa recherche, sa cloche et son avatar (« CM » en dur) ne sont pas encore fonctionnels.
- **Boutons de connexion rapide** (`LoginView.vue`, `v-if="true"`) : à désactiver avant une mise en production.