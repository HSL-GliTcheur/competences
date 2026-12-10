<script setup>
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import { createClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { newCollaborateurSchema } from '@/schemas/CollaborateurSchemas'
import {
  creerCompteCollaborateur,
  finaliserRoleCollaborateur
} from '@/services/collaborateurAccountService'

const PENDING_COLLABORATEUR_KEY = 'rh.pendingCollaborateurUuid'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const supabaseCreation = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  }
)

const nom = ref('')
const prenom = ref('')
const email = ref('')
const motDePasse = ref('')
const enCours = ref(false)
const messageSucces = ref('')
const messageErreur = ref('')
const erreursChamps = ref({})
const pendingUserUuid = ref('')
const erreurRecuperation = ref('')
const avertissementStockage = ref('')

try {
  const savedUserUuid = sessionStorage.getItem(PENDING_COLLABORATEUR_KEY)
  if (savedUserUuid) {
    if (UUID_PATTERN.test(savedUserUuid)) {
      pendingUserUuid.value = savedUserUuid
    } else {
      erreurRecuperation.value =
        'L’identifiant du compte à reprendre est invalide. Contactez un administrateur avant de recommencer.'
    }
  }
} catch {
  erreurRecuperation.value =
    'La reprise du compte ne peut pas être lue dans cette session. Contactez un administrateur avant de recommencer.'
}

function memoriserCompteAReprendre(userUuid) {
  pendingUserUuid.value = userUuid
  try {
    sessionStorage.setItem(PENDING_COLLABORATEUR_KEY, userUuid)
  } catch {
    avertissementStockage.value =
      'Gardez cette page ouverte : la reprise ne pourra pas être conservée après fermeture de l’onglet.'
  }
}

function effacerCompteAReprendre() {
  pendingUserUuid.value = ''
  try {
    sessionStorage.removeItem(PENDING_COLLABORATEUR_KEY)
  } catch {
    avertissementStockage.value =
      'Le compte est finalisé, mais son état local n’a pas pu être effacé. Une reprise éventuelle est sans risque.'
  }
}

function afficherSuccesCompte(emailConfirmedAt) {
  messageErreur.value = ''
  messageSucces.value = emailConfirmedAt
    ? 'Le compte Collaborateur a été créé et son adresse e-mail est confirmée.'
    : 'Le compte Collaborateur a été créé. La confirmation de son adresse e-mail reste nécessaire avant connexion.'
  nom.value = ''
  prenom.value = ''
  email.value = ''
  motDePasse.value = ''
}

async function reprendreFinalisation() {
  if (!pendingUserUuid.value || enCours.value) return

  enCours.value = true
  messageErreur.value = ''
  messageSucces.value = ''

  try {
    const result = await finaliserRoleCollaborateur(supabase, pendingUserUuid.value)
    if (result.status === 'pending') {
      messageErreur.value =
        `Le compte existe, mais son rôle reste à finaliser. Vous pouvez réessayer sans recréer le compte. ${result.error.message}`
      return
    }

    effacerCompteAReprendre()
    afficherSuccesCompte(result.emailConfirmedAt)
  } catch (error) {
    messageErreur.value =
      `Le compte existe, mais son rôle n’a pas pu être vérifié. Réessayez sans recréer le compte. ${error.message}`
  } finally {
    enCours.value = false
  }
}

async function creerCollaborateur() {
  if (pendingUserUuid.value || erreurRecuperation.value) return

  messageSucces.value = ''
  messageErreur.value = ''
  erreursChamps.value = {}

  // Validation avec Zod avant tout appel réseau
  const validation = newCollaborateurSchema.safeParse({
    prenom: prenom.value,
    nom: nom.value,
    email: email.value.trim(),
    motDePasse: motDePasse.value
  })

  if (!validation.success) {
    validation.error.issues.forEach((issue) => {
      const champ = issue.path[0]
      if (champ && !erreursChamps.value[champ]) {
        erreursChamps.value[champ] = issue.message
      }
    })
    return
  }

  enCours.value = true

  try {
    // 1. Création du compte via GoTrue (sans déconnecter le RH)
    const result = await creerCompteCollaborateur(
      supabaseCreation,
      supabase,
      validation.data,
      memoriserCompteAReprendre
    )

    if (result.status === 'existing') {
      messageErreur.value =
        'Cette adresse e-mail est déjà utilisée. Aucun nouveau compte n’a été créé. Vérifiez le compte existant avant de réessayer.'
      motDePasse.value = ''
      return
    }

    if (result.status === 'pending') {
      messageErreur.value =
        `Le compte Auth a été créé, mais son rôle reste à finaliser. Réessayez avec le bouton ci-dessous ; le compte ne sera pas recréé. ${result.error.message}`
      motDePasse.value = ''
      return
    }

    effacerCompteAReprendre()
    afficherSuccesCompte(result.emailConfirmedAt)
  } catch (error) {
    if (pendingUserUuid.value) {
      motDePasse.value = ''
    }
    messageErreur.value =
      error.message || 'Impossible de créer le collaborateur. Vérifiez si le compte existe avant de relancer.'
  } finally {
    enCours.value = false
  }
}
</script>

<template>
  <main>

    <h1>Créer un collaborateur</h1>
    <p>
      Le RH choisit un mot de passe initial. Le compte recevra automatiquement le rôle
      collaborateur.
    </p>

    <section v-if="erreurRecuperation" role="alert">
      <p>{{ erreurRecuperation }}</p>
    </section>

    <section v-else-if="pendingUserUuid" aria-live="polite">
      <p role="status">
        Un compte Auth a été créé, mais son rôle Collaborateur doit encore être finalisé.
        La reprise cible le même compte et ne crée pas de doublon.
      </p>
      <p v-if="avertissementStockage" role="alert">{{ avertissementStockage }}</p>
      <p v-if="messageErreur" role="alert">{{ messageErreur }}</p>
      <p v-if="messageSucces" role="status">{{ messageSucces }}</p>
      <button type="button" :disabled="enCours" @click="reprendreFinalisation">
        {{ enCours ? 'Finalisation en cours…' : 'Réessayer la finalisation' }}
      </button>
    </section>

    <form v-else novalidate @submit.prevent="creerCollaborateur">
      <div>
        <label for="prenom">Prénom</label>
        <input id="prenom" v-model="prenom" type="text" autocomplete="given-name" />
        <p v-if="erreursChamps.prenom" role="alert">{{ erreursChamps.prenom }}</p>
      </div>

      <div>
        <label for="nom">Nom</label>
        <input id="nom" v-model="nom" type="text" autocomplete="family-name" />
        <p v-if="erreursChamps.nom" role="alert">{{ erreursChamps.nom }}</p>
      </div>

      <div>
        <label for="email">Adresse e-mail</label>
        <input id="email" v-model="email" type="email" autocomplete="email" />
        <p v-if="erreursChamps.email" role="alert">{{ erreursChamps.email }}</p>
      </div>

      <div>
        <label for="mot-de-passe">Mot de passe initial (8 caractères minimum)</label>
        <input
          id="mot-de-passe"
          v-model="motDePasse"
          type="password"
          autocomplete="new-password"
        />
        <p v-if="erreursChamps.motDePasse" role="alert">{{ erreursChamps.motDePasse }}</p>
      </div>

      <p v-if="messageErreur" role="alert">{{ messageErreur }}</p>
      <p v-if="messageSucces" role="status">{{ messageSucces }}</p>
      <p v-if="avertissementStockage" role="alert">{{ avertissementStockage }}</p>

      <button type="submit" :disabled="enCours">
        {{ enCours ? 'Création en cours…' : 'Créer le collaborateur' }}
      </button>
    </form>
  </main>
</template>

<style scoped>
main {
  max-width: 780px;
}

h1 {
  margin: 0;
  font: 700 36px/1.1 var(--sc-police-titre);
  letter-spacing: -0.03em;
}

p {
  color: var(--sc-gris);
  font-size: 14px;
}

form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
  gap: var(--sc-5);
  padding: var(--sc-5);
  background: var(--sc-blanc);
  border: 1px solid var(--sc-ligne);
  border-radius: var(--sc-rayon-lg);
}

form div {
  display: grid;
  gap: var(--sc-2);
  align-content: start;
}

label {
  font-size: 13.5px;
  font-weight: 600;
}

input {
  height: 44px;
  padding: 0 14px;
  background: var(--sc-champ);
  border: 1.5px solid var(--sc-ligne-forte);
  border-radius: var(--sc-rayon);
  color: var(--sc-encre);
  font: 15px var(--sc-police);
}

input:focus {
  outline: none;
  background: var(--sc-blanc);
  border-color: var(--sc-bleu);
  box-shadow: 0 0 0 4px var(--sc-bleu-pale);
}

/* Messages et bouton : sur toute la largeur du formulaire */
form p,
button {
  grid-column: 1 / -1;
  margin: 0;
}

form [role='alert'] {
  color: var(--sc-rouge);
}

form [role='status'] {
  color: var(--sc-vert);
}

button {
  justify-self: start;
  height: 40px;
  padding: 0 18px;
  border: none;
  border-radius: var(--sc-rayon);
  background: var(--sc-bleu);
  color: white;
  font: 600 14px var(--sc-police);
  cursor: pointer;
}

button:hover {
  background: var(--sc-bleu-fonce);
}

button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
