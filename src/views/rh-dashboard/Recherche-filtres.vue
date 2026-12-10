<script setup>

//////////////////////////////////////////////////////////////////////////////////////////////////// Partie import

import { ref, onMounted, computed, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { getCollaborateurs } from '@/services/rhService'

//////////////////////////////////////////////////////////////////////////////////////////////////// variables

const listeCompetences = ref([])
const listeCollab = ref([])
const mailSelectionne = ref('')
const competenceSelectionne = ref('')
const listeCategories = ref([])
const blocSelectionne = ref('')
const categorieSelectionne = ref('')
const sensSort = ref(1)
const sortColonne = ref('nom')
const chargement = ref(true)
const messageErreur = ref('')

//////////////////////////////////////////////////////////////////////////////////////////////////// fonction à l'initialisation de la page

onMounted(async () => {
    try {
        // Ici, on récupère les données des tables collaborateur et compétence
        const [compRes, catRes, collabData] = await Promise.all([
            supabase
            .from('competence')
            .select('id_competence, code, nom, id_categorie')
            .order('code'),
            supabase
            .from('categorie')
            .select('id_categorie, code, nom, id_categorie1')
            .order('code'),
            getCollaborateurs()
        ])
        if (compRes.error) throw compRes.error
        if (catRes.error) throw catRes.error

        listeCompetences.value = compRes.data
        listeCategories.value = catRes.data

        // Ici, on vient transformer les données du tableau en objets utilisables dans la partie vue ou dans d'autres fonctions
        listeCollab.value = collabData.map(c => {
            const competences = c.competences ?? []          // tableau d'id_competence
            return {
                id: c.id,
                email: c.email ?? '',
                nom: `${c.prenom ?? ''} ${c.nom ?? ''}`.trim() || (c.email ?? '').split('@')[0],
                competences,
                nbCompetences: competences.length
            }
        })
    } catch (e) {
        console.error(e)
        messageErreur.value = 'Impossible de récupérer les collaborateurs.'
    } finally {
        chargement.value = false
    }
})

//////////////////////////////////////////////////////////////////////////////////////////////////// Partie filtrage (computed)

// Menu déroulant : identique à SuiviCompetence
const suggestionsCompetences = computed(() => {
    if (!competenceSelectionne.value) return []
    if (listeCompetences.value.some(comp => comp.nom === competenceSelectionne.value)) return []

    const recherche = normaliser(competenceSelectionne.value)
    return competencesDuPerimetre.value.filter(comp => normaliser(comp.nom).includes(recherche))
})

// Ids des compétences qui correspondent au texte tapé (marche avec un texte partiel ou une compétence choisie)
const idsCompetencesRecherchees = computed(() => {
    // Aucun filtre lié aux compétences : on ne filtre pas
    if (!blocSelectionne.value && !categorieSelectionne.value && !competenceSelectionne.value) return null

    const recherche = normaliser(competenceSelectionne.value)
    return new Set(
        competencesDuPerimetre.value
            .filter(c => !recherche || normaliser(c.nom).includes(recherche))
            .map(c => c.id_competence)
    )
})

// Filtrage combiné : mail ET compétence
const collabFiltres = computed(() => {
    const mail = normaliser(mailSelectionne.value)
    const ids = idsCompetencesRecherchees.value

    return listeCollab.value.filter(collab => {
        const okMail = !mail || normaliser(collab.email).includes(mail)
        const okComp = !ids || collab.competences.some(id => ids.has(id))
        return okMail && okComp
    })
})

// Tri : même logique que competencesSort
const collabSort = computed(() => {
    return [...collabFiltres.value].sort((a, b) => {
        const va = a[sortColonne.value]
        const vb = b[sortColonne.value]
        if (typeof va === 'number') return (va - vb) * sensSort.value
        return va.localeCompare(vb, undefined, { numeric: true }) * sensSort.value
    })
})

const filtreActif = computed(() =>
    mailSelectionne.value || blocSelectionne.value || categorieSelectionne.value || competenceSelectionne.value
)

// Les blocs : lignes de categorie sans parent
const listeBlocs = computed(() => listeCategories.value.filter(c => c.id_categorie1 === null))

// Les catégories : toutes si aucun bloc choisi, sinon seulement celles du bloc
const sousCategories = computed(() => listeCategories.value.filter(c =>
    c.id_categorie1 !== null &&
    (!blocSelectionne.value || c.id_categorie1 === blocSelectionne.value)
))

// Permet de retrouver le bloc d'une catégorie : { id_categorie: id_bloc }
const blocDeCategorie = computed(() =>
    Object.fromEntries(listeCategories.value.map(c => [c.id_categorie, c.id_categorie1]))
)

// Compétences qui correspondent au bloc / à la catégorie choisis
const competencesDuPerimetre = computed(() => listeCompetences.value.filter(comp => {
    if (categorieSelectionne.value) return comp.id_categorie === categorieSelectionne.value
    if (blocSelectionne.value) return blocDeCategorie.value[comp.id_categorie] === blocSelectionne.value
    return true
}))

//////////////////////////////////////////////////////////////////////////////////////////////////// Fonctions utiles

function choisirCompetence(comp) {
    competenceSelectionne.value = comp.nom
    categorieSelectionne.value = comp.id_categorie
}

// Compétences du collaborateur qui correspondent à la recherche (pour afficher les badges)
function competencesCorrespondantes(collab) {
    const ids = idsCompetencesRecherchees.value
    if (!ids) return []
    return listeCompetences.value.filter(c => ids.has(c.id_competence) && collab.competences.includes(c.id_competence))
}

function normaliser(string) {
    return (string ?? '')            // évite une erreur si l'email est null
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim()
}

function resetCompS() {
    mailSelectionne.value = ""
    blocSelectionne.value = ""
    categorieSelectionne.value = ""
    competenceSelectionne.value = ""
}

function sortCollab(nom_colonne) {
    if (nom_colonne !== sortColonne.value) {
        sortColonne.value = nom_colonne
        sensSort.value = 1
    } else {
        sensSort.value = sensSort.value * -1
    }
}

//////////////////////////////////////////////////////////////////////////////////////////////////// Observateurs d'évènements

watch(blocSelectionne, () => {
    categorieSelectionne.value = ""
    competenceSelectionne.value = ""
})

</script>

<template>

<div class="sc-entete-page">
    <div>
        <p class="sc-surtitre">Collaborateurs</p>
        <h1 class="sc-h1">Recherche des collaborateurs</h1>
        <p class="sc-texte-2">Recherchez les collaborateurs via leur adresse mail ou les compétences qu'ils ont validées.</p>
    </div>
</div>

<div class="sc-pile sc-pile--large">

    <!-- Filtres -->
    <section class="sc-carte">
        <div class="sc-carte__entete">
            <h2 class="sc-h3">Filtres</h2>
            <button type="button" class="sc-btn sc-btn--discret sc-btn--petit" @click="resetCompS">
                <Icone nom="croix" />
                Réinitialiser
            </button>
        </div>

        <div class="sc-grille">
            <!-- Recherche par mail -->
            <div class="sc-champ">
                <label class="sc-label" for="RechercheMail">Adresse mail</label>
                <div class="sc-input-icone">
                    <Icone nom="recherche" />
                    <input class="sc-input" id="RechercheMail" type="text" v-model="mailSelectionne" placeholder="Entrez une adresse mail" autocomplete="off">
                </div>
            </div>

            <!-- Bloc -->
            <div class="sc-champ">
                <label class="sc-label" for="RechercheBloc">Bloc</label>
                <select class="sc-input" id="RechercheBloc" v-model="blocSelectionne">
                    <option value="">Tous les blocs</option>
                    <option v-for="bloc in listeBlocs" :key="bloc.id_categorie" :value="bloc.id_categorie">
                        {{ bloc.code }} - {{ bloc.nom }}
                    </option>
                </select>
            </div>

            <!-- Catégorie -->
            <div class="sc-champ">
                <label class="sc-label" for="RechercheCate">Catégorie</label>
                <select class="sc-input" id="RechercheCate" v-model="categorieSelectionne">
                    <option value="">Toutes les catégories</option>
                    <option v-for="cat in sousCategories" :key="cat.id_categorie" :value="cat.id_categorie">
                        {{ cat.code }} - {{ cat.nom }}
                    </option>
                </select>
            </div>

            <!-- Recherche par compétence (menu déroulant inchangé) -->
            <div class="sc-champ">
                <label class="sc-label" for="RechercheComp">Compétence</label>
                <div class="sc-suggestions-cadre">
                    <div class="sc-input-icone">
                        <Icone nom="recherche" />
                        <input class="sc-input" id="RechercheComp" type="text" v-model="competenceSelectionne" placeholder="Entrez une compétence" autocomplete="off">
                    </div>
                    <ul v-if="suggestionsCompetences.length > 0" class="sc-suggestions">
                        <li v-for="comp in suggestionsCompetences" :key="comp.id_competence">
                            <button type="button" @click="choisirCompetence(comp)">
                                <span class="sc-comp" :class="'sc-comp--b' + String(comp.code).charAt(0)">{{ comp.code }}</span>
                                {{ comp.nom }}
                            </button>
                        </li>
                    </ul>
                </div>
            </div>
        </div>
    </section>

    <!-- Résultats -->
    <section class="sc-pile">
        <div class="sc-entete-section">
            <h2 class="sc-h3">Collaborateurs</h2>
            <span class="sc-tag">{{ collabSort.length }} collaborateur(s)</span>
        </div>

        <p v-if="chargement" class="sc-texte-2">Chargement des collaborateurs...</p>
        <p v-else-if="messageErreur" role="alert">{{ messageErreur }}</p>

        <div v-else-if="collabSort.length > 0" class="sc-tableau-cadre">
            <table class="sc-tableau">
                <thead>
                    <tr>
                        <th :aria-sort="sortColonne === 'nom' ? (sensSort === 1 ? 'ascending' : 'descending') : 'none'">
                            <button type="button" class="sc-tableau__tri" :class="{ 'est-actif': sortColonne === 'nom' }" @click="sortCollab('nom')">
                                Collaborateur
                                <span class="sc-tableau__fleche" aria-hidden="true">{{ sensSort === 1 && sortColonne === 'nom' ? '↑' : '↓' }}</span>
                            </button>
                        </th>
                        <th>E-mail</th>
                        <th v-if="idsCompetencesRecherchees">Compétences correspondantes</th>
                        <th class="sc-tableau__col-nombre" :aria-sort="sortColonne === 'nbCompetences' ? (sensSort === 1 ? 'ascending' : 'descending') : 'none'">
                            <button type="button" class="sc-tableau__tri" :class="{ 'est-actif': sortColonne === 'nbCompetences' }" @click="sortCollab('nbCompetences')">
                                Compétences validées
                                <span class="sc-tableau__fleche" aria-hidden="true">{{ sensSort === 1 && sortColonne === 'nbCompetences' ? '↑' : '↓' }}</span>
                            </button>
                        </th>
                        <th>Action</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="collab in collabSort" :key="collab.id">
                        <td>{{ collab.nom }}</td>
                        <td>{{ collab.email }}</td>
                        <td v-if="idsCompetencesRecherchees">
                            <span v-for="comp in competencesCorrespondantes(collab)" :key="comp.id_competence"
                                  class="sc-comp" :class="'sc-comp--b' + String(comp.code).charAt(0)" :title="comp.nom">
                                {{ comp.code }}
                            </span>
                        </td>
                        <td class="sc-tableau__col-nombre"><span class="sc-tableau__nombre">{{ collab.nbCompetences }}</span></td>
                        <td>
                            <RouterLink class="sc-btn sc-btn--contour sc-btn--petit" :to="`/rh/collaborateur/${collab.id}`">
                                Voir le portfolio
                            </RouterLink>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <!-- Filtre sans résultat -->
        <div v-else-if="filtreActif" class="sc-vide">
            <Icone nom="recherche" taille="grande" />
            <p class="sc-vide__titre">Aucun collaborateur trouvé</p>
            <p>Aucun collaborateur ne correspond à votre recherche.</p>
            <button type="button" class="sc-btn sc-btn--contour sc-btn--petit" @click="resetCompS">
                <Icone nom="croix" />
                Réinitialiser la recherche
            </button>
        </div>

        <!-- Aucun collaborateur en base -->
        <div v-else class="sc-vide">
            <Icone nom="calques" taille="grande" />
            <p class="sc-vide__titre">Aucun collaborateur</p>
            <p>Aucun collaborateur n'est encore enregistré.</p>
        </div>
    </section>
</div>

</template>