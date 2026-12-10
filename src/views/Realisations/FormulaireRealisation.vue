<script setup>
import { ref, reactive, onMounted, onUnmounted, computed, watch } from 'vue'
import { supabase } from '../../lib/supabase'
import Icone from '@/components/Icone.vue'
import { envoieIARealisation } from '@/services/iaService.js'
import { realisationSchema } from '@/schemas/RealisationSchemas'

// 2. États de la page
const utilisateur = ref(null)

// Les listes issues de la base de données
const listeCompetences = ref([])
const listeCategories = ref([])
const chargementIA = ref(false)
const delaiRestantIA = ref(0)
let intervalleDelaiIA = null
const enregistrement = ref(false)
const erreurEnregistrement = ref('')

// Filtres
const recherche = ref('')
const blocSelectionne = ref('') // Niveau 1
const categorieSelectionnee = ref('') // Niveau 2
const afficherUniquementCochees = ref(false)

// Erreurs de validation Zod
const erreursChamps = ref({})

// 3. Modèle du formulaire
const form = reactive({
  type: '',
  nom: '',
  description: '',
  date_debut: '',
  date_fin: '',
  source: '',
  competencesSelect: []
})

const cleDelaiIA = () => `delai-ia-realisation-${utilisateur.value.id}`

const actualiserDelaiIA = () => {
  const cle = cleDelaiIA()
  const valeurFin = window.localStorage.getItem(cle)
  const fin = Number(valeurFin)

  if (!valeurFin || !Number.isFinite(fin) || fin <= Date.now()) {
    window.localStorage.removeItem(cle)
    delaiRestantIA.value = 0
    if (intervalleDelaiIA) {
      window.clearInterval(intervalleDelaiIA)
      intervalleDelaiIA = null
    }
    return
  }

  delaiRestantIA.value = Math.ceil((fin - Date.now()) / 1000)
  if (!intervalleDelaiIA) {
    intervalleDelaiIA = window.setInterval(actualiserDelaiIA, 1000)
  }
}

const gererChangementDelaiIA = (event) => {
  if (utilisateur.value && event.key === cleDelaiIA()) {
    actualiserDelaiIA()
  }
}

// 4. Connexion et récupération des données
onMounted(async () => {
  const { data: authData, error: authError } = await supabase.auth.getUser()

  if (authError || !authData.user) {
    alert('Votre session a expiré. Veuillez vous reconnecter.')
    return
  }

  utilisateur.value = authData.user
  window.addEventListener('storage', gererChangementDelaiIA)
  actualiserDelaiIA()

  // Récupération de TOUTES les catégories
  const { data: catData, error: catError } = await supabase.from('categorie').select('*')
  if (!catError) listeCategories.value = catData

  // Récupération de TOUTES les compétences
  const { data: compData, error: compError } = await supabase.from('competence').select('*')
  if (compError) {
    alert('Erreur chargement : ' + compError.message)
  } else {
    listeCompetences.value = compData
  }
})

onUnmounted(() => {
  window.removeEventListener('storage', gererChangementDelaiIA)
  if (intervalleDelaiIA) {
    window.clearInterval(intervalleDelaiIA)
  }
})

// --- GESTION DES LISTES DEROULANTES ---

watch(blocSelectionne, () => {
  categorieSelectionnee.value = ''
})

const listeBlocsPrincipaux = computed(() => {
  return listeCategories.value.filter(cat => cat.id_categorie1 === null)
})

const listeSousCategories = computed(() => {
  let sousCats = listeCategories.value.filter(cat => cat.id_categorie1 !== null)
  if (blocSelectionne.value !== '') {
    sousCats = sousCats.filter(cat => cat.id_categorie1 === blocSelectionne.value)
  }
  return sousCats
})

// 5. Filtrage final des compétences
const competencesFiltrees = computed(() => {
  let resultat = listeCompetences.value.map(comp => {
    const sousCat = listeCategories.value.find(c => c.id_categorie === comp.id_categorie)
    const idBlocParent = (sousCat && sousCat.id_categorie1) ? sousCat.id_categorie1 : null

    return {
      ...comp,
      nom_sous_categorie: sousCat ? sousCat.nom : 'Non classée',
      code_sous_categorie: sousCat ? sousCat.code : '',
      id_bloc_parent: idBlocParent
    }
  })

  if (categorieSelectionnee.value !== '') {
    resultat = resultat.filter(comp => comp.id_categorie === categorieSelectionnee.value)
  } else if (blocSelectionne.value !== '') {
    resultat = resultat.filter(comp => comp.id_bloc_parent === blocSelectionne.value)
  }

  if (recherche.value !== '') {
    const terme = recherche.value.toLowerCase()
    resultat = resultat.filter(comp =>
      (comp.code && comp.code.toLowerCase().includes(terme)) ||
      (comp.nom && comp.nom.toLowerCase().includes(terme)) ||
      (comp.nom_sous_categorie && comp.nom_sous_categorie.toLowerCase().includes(terme))
    )
  }

  if (afficherUniquementCochees.value) {
    resultat = resultat.filter(comp => form.competencesSelect.includes(comp.id_competence))
  }

  resultat.sort((a, b) => {
    if (!a.code) return 1
    if (!b.code) return -1
    return a.code.localeCompare(b.code, undefined, { numeric: true })
  })

  return resultat
})

const cocherCompetencesAvecIA = async () => {
  if (chargementIA.value) return

  try {
    actualiserDelaiIA()
    if (delaiRestantIA.value > 0) return

    window.localStorage.setItem(cleDelaiIA(), String(Date.now() + 90000))
    actualiserDelaiIA()
    chargementIA.value = true

    const reponse = await envoieIARealisation(form.description, listeCompetences.value)

    // Le service doit renvoyer le tableau JSON de codes demandé dans le prompt.
    const codesProposes = JSON.parse(reponse)
    if (!Array.isArray(codesProposes) || !codesProposes.every(code => typeof code === 'string')) {
      throw new Error('La réponse de l’IA n’est pas une liste de codes valide.')
    }

    const codesInconnus = codesProposes.filter(code =>
      !listeCompetences.value.some(competence => competence.code === code)
    )
    if (codesInconnus.length > 0) {
      throw new Error(`L’IA a renvoyé des codes inconnus : ${codesInconnus.join(', ')}`)
    }

    // Les cases utilisent les identifiants de compétence, pas leurs codes.
    const nouvellesSelections = listeCompetences.value
      .filter(competence => codesProposes.includes(competence.code))
      .map(competence => competence.id_competence)

    // Conserve les choix manuels et ajoute les compétences proposées par l’IA.
    form.competencesSelect = Array.from(
      new Set([...form.competencesSelect, ...nouvellesSelections])
    )
  } catch (error) {
    console.error('Erreur lors de la sélection des compétences par IA :', error)
    if (error instanceof Error) {
      alert('Impossible de sélectionner les compétences : ' + error.message)
    } else {
      alert('Impossible de sélectionner les compétences à cause d’une erreur inattendue.')
    }
  } finally {
    chargementIA.value = false
  }
}

// 6. Soumission du formulaire
const enregistrerRealisation = async () => {
  if (enregistrement.value) return

  erreursChamps.value = {}
  erreurEnregistrement.value = ''

  const validation = realisationSchema.safeParse({
    type: form.type,
    nom: form.nom,
    description: form.description,
    date_debut: form.date_debut,
    date_fin: form.date_fin,
    source: form.source,
    competencesSelect: form.competencesSelect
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

  enregistrement.value = true

  try {
    const competenceIds = Array.from(
      new Set(validation.data.competencesSelect.map((id) => Number(id)))
    )

    const { error: rpcError } = await supabase.rpc('creer_realisation_atomique', {
      p_nom: validation.data.nom,
      p_description: validation.data.description,
      p_date_debut: validation.data.date_debut,
      p_date_fin: validation.data.date_fin || null,
      p_type: validation.data.type,
      p_source: validation.data.source || '',
      p_competence_ids: competenceIds
    })

    if (rpcError) {
      erreurEnregistrement.value =
        'Impossible d’enregistrer la réalisation (aucune donnée partielle n’a été créée) : ' +
        rpcError.message
      return
    }

    alert('Réalisation ajoutée avec succès !')

    // Reset uniquement après succès complet
    form.type = ''
    form.nom = ''
    form.description = ''
    form.date_debut = ''
    form.date_fin = ''
    form.source = ''
    form.competencesSelect = []
    recherche.value = ''
    afficherUniquementCochees.value = false
    blocSelectionne.value = ''
    categorieSelectionnee.value = ''
  } catch (err) {
    erreurEnregistrement.value =
      'Une erreur inattendue est survenue lors de l’enregistrement.'
  } finally {
    enregistrement.value = false
  }
}
</script>

<template>
  <div>
    <div class="sc-entete-page">
      <div>
        <p class="sc-surtitre">Réalisations</p>
        <h1 class="sc-h1">Nouvelle <span class="sc-marque">réalisation</span></h1>
        <p class="sc-texte-2">Décrivez ce que vous avez réalisé, puis reliez-le aux compétences du référentiel.</p>
      </div>
    </div>

    <form v-if="utilisateur" class="sc-pile" novalidate @submit.prevent="enregistrerRealisation">
      <div v-if="erreurEnregistrement" class="sc-alerte sc-alerte--erreur" role="alert">
        <Icone nom="erreur" />
        <div>{{ erreurEnregistrement }}</div>
      </div>

      <div class="sc-carte sc-form-colonnes">

        <!-- Colonne gauche : la réalisation -->
        <section class="sc-form-colonne">
          <h2 class="sc-h3 sc-form-colonne__titre"><span class="sc-form-colonne__num">01</span>La réalisation</h2>

          <div class="sc-cartes-choix sc-cartes-choix--compact" role="radiogroup" aria-label="Type de réalisation">
            <label class="sc-carte-choix" title="Stage, alternance, mission en entreprise">
              <input type="radio" value="Professionnelle" v-model="form.type" required />
              <span class="sc-carte-choix__icone">
                <Icone nom="mallette" />
              </span>
              <span class="sc-carte-choix__titre">Professionnelle</span>
              <span class="sc-carte-choix__coche">
                <Icone nom="check" />
              </span>
            </label>

            <label class="sc-carte-choix" title="Projet perso, cours, veille technologique">
              <input type="radio" value="Personnelle" v-model="form.type" required />
              <span class="sc-carte-choix__icone">
                <Icone nom="utilisateur" />
              </span>
              <span class="sc-carte-choix__titre">Personnelle</span>
              <span class="sc-carte-choix__coche">
                <Icone nom="check" />
              </span>
            </label>
          </div>
          <p v-if="erreursChamps.type" class="sc-texte-2" role="alert">{{ erreursChamps.type }}</p>

          <div class="sc-champ">
            <label class="sc-label" for="nom">Nom de la réalisation</label>
            <input id="nom" class="sc-input" type="text" v-model="form.nom"
              placeholder="Ex : Mise en place d'un serveur GLPI" />
            <p v-if="erreursChamps.nom" class="sc-texte-2" role="alert">{{ erreursChamps.nom }}</p>
          </div>

          <div class="sc-champ">
            <label class="sc-label" for="description">Description</label>
            <textarea id="description" class="sc-input" v-model="form.description" rows="3"
              placeholder="Contexte, objectif, outils utilisés, résultat obtenu…" :disabled="chargementIA"
              required></textarea>
            <p v-if="erreursChamps.description" class="sc-texte-2" role="alert">{{ erreursChamps.description }}</p>
            <button v-if="form.description.length > 25" type="button" class="sc-btn sc-btn--contour"
              :disabled="chargementIA || delaiRestantIA > 0" :aria-busy="chargementIA" @click="cocherCompetencesAvecIA">
              <span v-if="chargementIA" class="sc-chargement" aria-hidden="true"></span>
              <span v-if="chargementIA">Analyse en cours…</span>
              <span v-else-if="delaiRestantIA > 0">Nouvelle demande dans {{ delaiRestantIA }} s</span>
              <span v-else>Demander à l'IA de cocher les compétences</span>
            </button>
          </div>

          <div class="sc-grille">
            <div class="sc-champ">
              <label class="sc-label" for="date-debut">Début</label>
              <input id="date-debut" class="sc-input" type="date" v-model="form.date_debut" />
              <p v-if="erreursChamps.date_debut" class="sc-texte-2" role="alert">{{ erreursChamps.date_debut }}</p>
            </div>
            <div class="sc-champ">
              <label class="sc-label" for="date-fin">Fin <span class="sc-label__note">optionnel</span></label>
              <input id="date-fin" class="sc-input" type="date" v-model="form.date_fin" />
              <p v-if="erreursChamps.date_fin" class="sc-texte-2" role="alert">{{ erreursChamps.date_fin }}</p>
            </div>
          </div>

          <div class="sc-champ">
            <label class="sc-label" for="source">Source <span class="sc-label__note">optionnel</span></label>
            <div class="sc-input-icone">
              <Icone nom="lien" />
              <input id="source" class="sc-input" type="text" v-model="form.source"
                placeholder="Lien, entreprise ou cours" />
            </div>
            <p v-if="erreursChamps.source" class="sc-texte-2" role="alert">{{ erreursChamps.source }}</p>
          </div>
        </section>

        <!-- Colonne droite : les compétences, avec recherche et doubles filtres -->
        <section class="sc-form-colonne">
          <h2 class="sc-h3 sc-form-colonne__titre"><span class="sc-form-colonne__num">02</span>Compétences mobilisées
          </h2>

          <p v-if="erreursChamps.competencesSelect" class="sc-texte-2" role="alert">{{ erreursChamps.competencesSelect
          }}</p>

          <div class="sc-input-icone">
            <Icone nom="recherche" />
            <input class="sc-input" type="search" v-model="recherche" placeholder="Rechercher (ex : web…)"
              aria-label="Rechercher une compétence" />
          </div>

          <label class="sc-choix">
            <input type="checkbox" v-model="afficherUniquementCochees" />
            <span>Afficher uniquement les compétences cochées</span>
          </label>


          <div class="sc-grille">
            <select class="sc-input" v-model="blocSelectionne" aria-label="Filtrer par bloc">
              <option value="">Tous les blocs</option>
              <option v-for="bloc in listeBlocsPrincipaux" :key="bloc.id_categorie" :value="bloc.id_categorie">
                Bloc {{ bloc.code }} : {{ bloc.nom }}
              </option>
            </select>

            <select class="sc-input" v-model="categorieSelectionnee" aria-label="Filtrer par catégorie">
              <option value="">Toutes les catégories</option>
              <option v-for="cat in listeSousCategories" :key="cat.id_categorie" :value="cat.id_categorie">
                {{ cat.code }} - {{ cat.nom }}
              </option>
            </select>
          </div>

          <div class="sc-defilement">
            <p v-if="listeCompetences.length === 0" class="sc-defilement__vide">
              Chargement ou base de données vide…
            </p>

            <p v-else-if="competencesFiltrees.length === 0" class="sc-defilement__vide">
              Aucune compétence ne correspond à vos filtres.
            </p>

            <label v-for="comp in competencesFiltrees" :key="comp.id_competence" class="sc-choix">
              <input type="checkbox" :value="comp.id_competence" v-model="form.competencesSelect" />
              <span class="sc-comp" :class="'sc-comp--b' + String(comp.code).charAt(0)">{{ comp.code }}</span>
              <span>
                <span class="sc-competence__titre">{{ comp.nom }}</span><br />
                <span class="sc-texte-2">{{ comp.code_sous_categorie }} {{ comp.nom_sous_categorie }}</span>
              </span>
            </label>
          </div>
        </section>

      </div>

      <div class="sc-barre-actions">
        <span class="sc-barre-actions__info"><strong>{{ form.competencesSelect.length }}</strong> <span
            class="sc-masque-mobile">compétence(s) </span>sélectionnée(s)</span>
        <button type="submit" class="sc-btn sc-btn--accent" :disabled="listeCompetences.length === 0 || enregistrement"
          :aria-busy="enregistrement">
          <span v-if="enregistrement" class="sc-chargement" aria-hidden="true"></span>
          <Icone v-else nom="check" />
          <span>{{ enregistrement ? 'Enregistrement…' : 'Enregistrer' }}<span v-if="!enregistrement"
              class="sc-masque-mobile"> la réalisation</span></span>
        </button>
      </div>

    </form>
  </div>
</template>