<script setup>

import { ref, reactive, onMounted, computed, watch } from 'vue'
import { supabase } from '../lib/supabase'

//////////////////////////////////////////////////////////////////////////////////////////////////// variables

// Initialisation des variables
const listeCompetences = ref([])
const listeCompetencesEf = ref([])
const competenceSelectionne = ref('')
const sensSort = ref (-1)
const sortColonne = ref ('NbApparition')

//////////////////////////////////////////////////////////////////////////////////////////////////// fonction à l'initialisation de la page

// On utilise onMounted pour exécuter le code au chargement de la page
onMounted(async () => {

    // Récupération des variables utilisateurs
    const {data:authData,error:authError} = await supabase.auth.getUser()

    // Récupération des compétences
    const { data : compData, error : compError } = await supabase
        .from('competence')
        .select('*')
    if (!compError) listeCompetences.value = compData

    // Récupération des compétences ayant une réalisation attitrée
    const { data : compEData, error: compEError} = await supabase
        .from('competence')
        .select('id_competence, code, nom, valider!inner(situation!inner(id_utilisateur))')
        .eq('valider.situation.id_utilisateur', authData.user.id)
    if (!compEError) { listeCompetencesEf.value = compEData.map(c => ({
        id_competence: c.id_competence,
        code: c.code,
        nom: c.nom,
        NbApparition: c.valider.length
    }))}

})

//////////////////////////////////////////////////////////////////////////////////////////////////// Patie filtrage (computed)

// Gestion de l'input des compétences pour ajouter le menu déroulant lors de l'ajout de caractères dans la zone de texte
const suggestionsCompetences = computed (() => {
    if (!competenceSelectionne.value) return []
 
    // Une compétence vient d'être choisie dans la liste : on referme le menu déroulant
    if (listeCompetences.value.some(comp => comp.nom === competenceSelectionne.value)) return []
 
    const recherche = normaliser(competenceSelectionne.value)
    return listeCompetences.value.filter(comp =>
        normaliser(comp.nom).includes(recherche)
    )
})
 
// Filtrage du tableau en fonction de ce qui est entré dans l'input
const competencesFiltrees = computed (() => {
    if (!competenceSelectionne.value) return listeCompetencesEf.value
    const recherche = normaliser(competenceSelectionne.value)
    return listeCompetencesEf.value.filter(c => normaliser(c.nom).includes(recherche))
})
 
// Permet de changer l'ordre du tableau selon la colonne suivant un ordre de grandeur (plus petit vers le plus grand ou inversement)
const competencesSort = computed (() => {
    return [...competencesFiltrees.value].sort((a, b) => {
        const va = a[sortColonne.value]
        const vb = b[sortColonne.value]
 
        if (typeof va === 'number') {
            return (va - vb) * sensSort.value
        }
        return va.localeCompare(vb, undefined, { numeric: true }) * sensSort.value
    })
})

//////////////////////////////////////////////////////////////////////////////////////////////////// Fonctions utiles

// Fonction pour introduire le filtrage par compétence avec insertion automatique de la catégorie et du bloc
function choisirCompetence(comp) {
    competenceSelectionne.value = comp.nom
}

// Fonction qui permet de faire correspondre les normes d'encodages, faisant fonctionner la recherche quand il y a un accent dans la compétence
function normaliser(string) {
    return string
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
}

// Fonction qui permet de reset ce qui est inscrit dans l'input
function resetCompS() {
    competenceSelectionne.value = ""
}

// Permet de trier le tableau en fonction de la colonne envoyé dans la fonction
function sortComp(nom_colonne) {
    if (nom_colonne !== sortColonne.value) {
        sortColonne.value = nom_colonne;
        sensSort.value = -1;
    } else {
        sensSort.value = sensSort.value * -1
    }
}

</script>

<template>

<div class="sc-entete-page">
    <div>
        <p class="sc-surtitre">Compétences</p>
        <h1 class="sc-h1">Suivi des compétences</h1>
        <p class="sc-texte-2">Retrouvez les compétences que vous avez mobilisées et le nombre de réalisations associées à chacune.</p>
    </div>
</div>
 
<div class="sc-pile sc-pile--large">
 
    <!-- Filtre -->
    <section class="sc-carte">
        <div class="sc-carte__entete">
            <h2 class="sc-h3">Filtre</h2>
 
            <!-- Bouton pour vider la recherche -->
            <button type="button" class="sc-btn sc-btn--discret sc-btn--petit" @click="resetCompS">
                <Icone nom="croix" />
                Réinitialiser
            </button>
        </div>
 
        <!-- Zone de texte pour rechercher une compétence -->
        <div class="sc-champ">
            <label class="sc-label" for="SuiviRecherche">Compétence</label>
            <div class="sc-suggestions-cadre">
                <div class="sc-input-icone">
                    <Icone nom="recherche" />
                    <input class="sc-input" id="SuiviRecherche" type="text" v-model="competenceSelectionne" placeholder="Entrez une compétence" autocomplete="off">
                </div>
 
                <!-- Menu déroulant de l'input -->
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
    </section>
 
    <!-- Tableau des compétences mobilisées -->
    <section class="sc-pile">
        <div class="sc-entete-section">
            <h2 class="sc-h3">Compétences mobilisées</h2>
            <span class="sc-tag">{{ competencesSort.length }} compétence(s)</span>
        </div>
 
        <div v-if="competencesSort.length > 0" class="sc-tableau-cadre">
            <table class="sc-tableau">
                <thead>
                    <tr>
                        <th class="sc-tableau__col-code" :aria-sort="sortColonne === 'code' ? (sensSort === 1 ? 'ascending' : 'descending') : 'none'">
                            <button
                                type="button"
                                class="sc-tableau__tri"
                                :class="{ 'est-actif': sortColonne === 'code' }"
                                @click="sortComp('code')"
                            >
                                Code
                                <span class="sc-tableau__fleche" aria-hidden="true">{{ sensSort === 1 && sortColonne === 'code' ? '↑' : '↓' }}</span>
                            </button>
                        </th>
                        <th>Nom</th>
                        <th class="sc-tableau__col-nombre" :aria-sort="sortColonne === 'NbApparition' ? (sensSort === 1 ? 'ascending' : 'descending') : 'none'">
                            <button
                                type="button"
                                class="sc-tableau__tri"
                                :class="{ 'est-actif': sortColonne === 'NbApparition' }"
                                @click="sortComp('NbApparition')"
                            >
                                Nombre de réalisations
                                <span class="sc-tableau__fleche" aria-hidden="true">{{ sensSort === 1 && sortColonne === 'NbApparition' ? '↑' : '↓' }}</span>
                            </button>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <!-- On vient ajouter les lignes au tableau -->
                    <tr v-for="comp in competencesSort" :key="comp.id_competence">
                        <td><span class="sc-comp" :class="'sc-comp--b' + String(comp.code).charAt(0)">{{ comp.code }}</span></td>
                        <td>{{ comp.nom }}</td>
                        <td class="sc-tableau__col-nombre"><span class="sc-tableau__nombre">{{ comp.NbApparition }}</span></td>
                    </tr>
                </tbody>
            </table>
        </div>
 
        <!-- Recherche sans résultat -->
        <div v-else-if="competenceSelectionne" class="sc-vide">
            <Icone nom="recherche" taille="grande" />
            <p class="sc-vide__titre">Aucune compétence trouvée</p>
            <p>Aucune de vos compétences mobilisées ne correspond à « {{ competenceSelectionne }} ».</p>
            <button type="button" class="sc-btn sc-btn--contour sc-btn--petit" @click="resetCompS">
                <Icone nom="croix" />
                Réinitialiser la recherche
            </button>
        </div>
 
        <!-- Aucune compétence mobilisée -->
        <div v-else class="sc-vide">
            <Icone nom="calques" taille="grande" />
            <p class="sc-vide__titre">Aucune compétence mobilisée</p>
            <p>Ajoutez une réalisation et reliez-la à des compétences pour suivre votre progression.</p>
            <RouterLink class="sc-btn sc-btn--contour sc-btn--petit" to="/collaborateur/newrealisations">
                <Icone nom="plus" />
                Ajouter une réalisation
            </RouterLink>
        </div>
    </section>
 
</div>

</template>