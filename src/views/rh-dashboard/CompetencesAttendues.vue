<script setup>
import { ref, computed, onMounted } from 'vue'
import { supabase } from '@/lib/supabase'
import { competenceSchema } from '@/schemas/CompetenceSchemas'
import Icone from '@/components/Icone.vue'
import RhNavBar from '@/components/RhNavBar.vue'

// États de la page
const competences = ref([])
const categories = ref([])
const recherche = ref('')
const blocSelectionne = ref('')
const chargement = ref(true)
const erreurChargement = ref('')
const erreurAction = ref('')
const messageSucces = ref('')

// États du formulaire
const formulaireOuvert = ref(false)
const competenceEnCours = ref(null) // null = ajout, sinon id de la compétence modifiée
const formulaire = ref({ code: '', nom: '', id_categorie: null })
const enregistrement = ref(false)
const erreurFormulaire = ref('')

// 1. Chargement des données (les deux requêtes en parallèle)
const chargerDonnees = async () => {
    chargement.value = true
    erreurChargement.value = ''

    const [resComp, resCat] = await Promise.all([
        supabase.from('competence')
            .select('id_competence, code, nom, id_categorie, attendue, date_modification')
            .order('code'),
        supabase.from('categorie')
            .select('id_categorie, code, nom, id_categorie1')
            .order('code')
    ])

    if (resComp.error || resCat.error) {
        console.error(resComp.error?.message || resCat.error?.message)
        erreurChargement.value = 'Impossible de récupérer les compétences.'
    } else {
        competences.value = resComp.data
        categories.value = resCat.data
    }

    chargement.value = false
}

onMounted(chargerDonnees)

// 2. Blocs et rattachement des compétences
const blocs = computed(() => categories.value.filter(c => c.id_categorie1 === null))

// Une compétence est rattachée à une sous-catégorie, elle-même rattachée à un bloc
const trouverBloc = (idCategorie) => {
    const categorie = categories.value.find(c => c.id_categorie === idCategorie)
    if (!categorie) return null
    if (categorie.id_categorie1 === null) return categorie
    return categories.value.find(c => c.id_categorie === categorie.id_categorie1) || null
}

// Sous-catégories regroupées par bloc pour la liste déroulante du formulaire
const categoriesParBloc = computed(() => {
    return blocs.value.map(bloc => ({
        bloc,
        enfants: categories.value.filter(c => c.id_categorie1 === bloc.id_categorie)
    }))
})

// 3. Compétences attendues (même définition que le compteur du tableau de bord RH)
const competencesAttendues = computed(() => {
    return competences.value
        .filter(c => c.attendue)
        .map(c => ({ ...c, bloc: trouverBloc(c.id_categorie) }))
})

// 4. Recherche et filtre par bloc
const competencesAffichees = computed(() => {
    const texte = recherche.value.trim().toLowerCase()

    return competencesAttendues.value.filter(c => {
        const correspondTexte = !texte ||
            (c.nom || '').toLowerCase().includes(texte) ||
            (c.code || '').toLowerCase().includes(texte)
        const correspondBloc = !blocSelectionne.value ||
            c.bloc?.id_categorie === blocSelectionne.value
        return correspondTexte && correspondBloc
    })
})

// 5. Cartes statistiques
const modificationsDuMois = computed(() => {
    const debutMois = new Date()
    debutMois.setDate(1)
    debutMois.setHours(0, 0, 0, 0)

    // Les compétences retirées comptent aussi : un retrait est une modification
    return competences.value.filter(c =>
        c.date_modification && new Date(c.date_modification) >= debutMois
    ).length
})

const statistiques = computed(() => [
    { titre: 'Compétences attendues', icone: 'cible', valeur: competencesAttendues.value.length, pied: 'Total du référentiel' },
    { titre: 'Blocs de compétences', icone: 'calques', valeur: blocs.value.length, pied: 'Catégories organisées' },
    { titre: 'Dernières modifications', icone: 'horloge', valeur: modificationsDuMois.value, pied: 'Ce mois-ci' }
])

// 6. Formulaire d'ajout / modification
const ouvrirAjout = () => {
    competenceEnCours.value = null
    formulaire.value = { code: '', nom: '', id_categorie: null }
    erreurFormulaire.value = ''
    formulaireOuvert.value = true
}

const ouvrirModification = (comp) => {
    competenceEnCours.value = comp.id_competence
    formulaire.value = { code: comp.code, nom: comp.nom, id_categorie: comp.id_categorie }
    erreurFormulaire.value = ''
    formulaireOuvert.value = true
}

const fermerFormulaire = () => {
    formulaireOuvert.value = false
}

const enregistrer = async () => {
    erreurFormulaire.value = ''
    messageSucces.value = ''

    const validation = competenceSchema.safeParse(formulaire.value)
    if (!validation.success) {
        erreurFormulaire.value = validation.error.issues[0].message
        return
    }

    enregistrement.value = true

    let resultat
    if (competenceEnCours.value === null) {
        resultat = await supabase.from('competence')
            .insert(validation.data)
            .select()
    } else {
        resultat = await supabase.from('competence')
            .update(validation.data)
            .eq('id_competence', competenceEnCours.value)
            .select()
    }

    enregistrement.value = false

    // Avec la RLS, une écriture refusée peut renvoyer 0 ligne sans erreur : on vérifie les deux
    if (resultat.error || resultat.data.length === 0) {
        console.error(resultat.error?.message)
        erreurFormulaire.value = "L'enregistrement a échoué" +
            (resultat.error ? ' : ' + resultat.error.message : ' : action non autorisée.')
        return
    }

    messageSucces.value = competenceEnCours.value === null
        ? 'Compétence ajoutée.'
        : 'Compétence modifiée.'
    formulaireOuvert.value = false
    await chargerDonnees()
}

// 7. Retrait : on ne supprime pas la ligne, l'historique des réalisations est conservé
const retirer = async (comp) => {
    const ok = confirm(`Retirer « ${comp.nom} » des compétences attendues ?\nLes réalisations qui l'utilisent sont conservées.`)
    if (!ok) return

    erreurAction.value = ''
    messageSucces.value = ''

    const { data, error } = await supabase.from('competence')
        .update({ attendue: false })
        .eq('id_competence', comp.id_competence)
        .select()

    if (error || data.length === 0) {
        console.error(error?.message)
        erreurAction.value = 'Le retrait a échoué' + (error ? ' : ' + error.message : ' : action non autorisée.')
        return
    }

    messageSucces.value = `« ${comp.nom} » a été retirée des compétences attendues.`
    await chargerDonnees()
}
</script>

<template>
    <div>
        <RhNavBar />

        <!-- En-tête -->
        <div class="sc-entete-page">
            <div>
                <h1 class="sc-h1">Gestion des compétences attendues</h1>
                <p class="sc-texte-2">
                    Définissez et mettez à jour les compétences attendues par l'organisation.
                </p>
            </div>

            <button type="button" class="sc-btn sc-btn--principal" @click="ouvrirAjout">
                <Icone nom="plus" />
                Ajouter une compétence
            </button>
        </div>

        <div class="sc-pile sc-pile--large">

            <!-- Cartes statistiques -->
            <div class="sc-grille">
                <article v-for="stat in statistiques" :key="stat.titre" class="sc-stat">
                    <div class="sc-stat__haut">
                        {{ stat.titre }}
                        <span class="sc-stat__icone"><Icone :nom="stat.icone" /></span>
                    </div>
                    <div class="sc-stat__chiffre">{{ chargement ? '...' : stat.valeur }}</div>
                    <div class="sc-stat__pied">{{ stat.pied }}</div>
                </article>
            </div>

            <!-- Formulaire d'ajout / modification -->
            <section v-if="formulaireOuvert" class="sc-carte">
                <div class="sc-carte__entete">
                    <h2 class="sc-h3">
                        {{ competenceEnCours === null ? 'Ajouter une compétence' : 'Modifier la compétence' }}
                    </h2>
                </div>

                <form class="sc-pile" @submit.prevent="enregistrer">
                    <div class="formulaire-ligne">
                        <label class="sc-champ">
                            <span class="sc-label">Code</span>
                            <input v-model="formulaire.code" type="text" class="sc-input" />
                        </label>

                        <label class="sc-champ">
                            <span class="sc-label">Nom</span>
                            <input v-model="formulaire.nom" type="text" class="sc-input" />
                        </label>

                        <label class="sc-champ">
                            <span class="sc-label">Catégorie</span>
                            <select v-model="formulaire.id_categorie" class="sc-input">
                                <option :value="null" disabled>Choisir une catégorie</option>
                                <optgroup
                                    v-for="groupe in categoriesParBloc"
                                    :key="groupe.bloc.id_categorie"
                                    :label="groupe.bloc.code + ' - ' + groupe.bloc.nom"
                                >
                                    <option v-for="cat in groupe.enfants" :key="cat.id_categorie" :value="cat.id_categorie">
                                        {{ cat.code }} - {{ cat.nom }}
                                    </option>
                                </optgroup>
                            </select>
                        </label>
                    </div>

                    <div v-if="erreurFormulaire" class="sc-alerte sc-alerte--erreur" role="alert">
                        <Icone nom="erreur" />
                        <div>{{ erreurFormulaire }}</div>
                    </div>

                    <div class="actions">
                        <button type="submit" class="sc-btn sc-btn--principal" :disabled="enregistrement">
                            <span v-if="enregistrement" class="sc-chargement"></span>
                            Enregistrer
                        </button>
                        <button type="button" class="sc-btn sc-btn--discret" @click="fermerFormulaire">
                            Annuler
                        </button>
                    </div>
                </form>
            </section>

            <!-- Liste des compétences attendues -->
            <section class="sc-carte">

                <div v-if="messageSucces" class="sc-alerte sc-alerte--succes" role="status">
                    <Icone nom="valide" />
                    <div>{{ messageSucces }}</div>
                </div>
                <div v-if="erreurAction" class="sc-alerte sc-alerte--erreur" role="alert">
                    <Icone nom="erreur" />
                    <div>{{ erreurAction }}</div>
                </div>

                <!-- Recherche et filtre -->
                <div class="barre-outils">
                    <div class="sc-input-icone">
                        <Icone nom="recherche" />
                        <input
                            v-model="recherche"
                            type="search"
                            class="sc-input"
                            placeholder="Rechercher une compétence attendue..."
                        />
                    </div>

                    <select v-model="blocSelectionne" class="sc-input filtre-bloc">
                        <option value="">Tous les blocs</option>
                        <option v-for="bloc in blocs" :key="bloc.id_categorie" :value="bloc.id_categorie">
                            {{ bloc.code }} - {{ bloc.nom }}
                        </option>
                    </select>
                </div>

                <!-- Erreur de chargement -->
                <div v-if="erreurChargement" class="sc-alerte sc-alerte--erreur" role="alert">
                    <Icone nom="erreur" />
                    <div>{{ erreurChargement }}</div>
                </div>

                <!-- Chargement -->
                <p v-else-if="chargement" class="sc-texte-2">Chargement des compétences...</p>

                <!-- Liste vide -->
                <div v-else-if="competencesAffichees.length === 0" class="sc-vide">
                    <Icone nom="cible" taille="grande" />
                    <p class="sc-vide__titre">Aucune compétence attendue</p>
                    <p class="sc-texte-2">
                        {{ recherche || blocSelectionne
                            ? 'Aucun résultat pour cette recherche.'
                            : 'Ajoutez une première compétence pour commencer.' }}
                    </p>
                </div>

                <!-- Tableau -->
                <div v-else class="sc-tableau-cadre">
                    <table class="sc-tableau">
                        <thead>
                            <tr>
                                <th>Compétence attendue</th>
                                <th>Bloc</th>
                                <th>Statut</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="comp in competencesAffichees" :key="comp.id_competence">
                                <td><strong>{{ comp.code }}</strong> {{ comp.nom }}</td>
                                <td>
                                    <span v-if="comp.bloc" class="sc-tag sc-tag--bleu">{{ comp.bloc.code }}</span>
                                </td>
                                <td><span class="sc-tag sc-tag--vert">Attendue</span></td>
                                <td>
                                    <div class="actions">
                                        <button type="button" class="sc-btn sc-btn--petit sc-btn--contour" title="Modifier" @click="ouvrirModification(comp)">
                                            <Icone nom="crayon" />
                                        </button>
                                        <button type="button" class="sc-btn sc-btn--petit sc-btn--contour" title="Retirer" @click="retirer(comp)">
                                            <Icone nom="corbeille" />
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    </div>
</template>

<style scoped>
.barre-outils {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--sc-3);
    margin-bottom: var(--sc-4);
}
.barre-outils .sc-input-icone { flex: 1 1 280px; max-width: 420px; }
.filtre-bloc { width: auto; }
.formulaire-ligne {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--sc-3);
}
.actions { display: flex; gap: var(--sc-2); }
.sc-carte > .sc-alerte { margin-bottom: var(--sc-4); }
</style>
