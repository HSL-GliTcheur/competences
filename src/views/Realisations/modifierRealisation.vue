<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { supabase } from '../../lib/supabase'
import Icone from '@/components/Icone.vue'
import { realisationSchema } from '@/schemas/RealisationSchemas'

const route = useRoute()
const router = useRouter()

const utilisateur = ref(null)
const realisation = ref(null)
const listeCompetences = ref([])
const listeCategories = ref([])
const competencesInitiales = ref([])
const chargement = ref(true)
const enregistrement = ref(false)
const erreurChargement = ref('')
const erreurEnregistrement = ref('')

const recherche = ref('')
const blocSelectionne = ref('')
const categorieSelectionnee = ref('')

// Le formulaire commence vide, puis reçoit les valeurs de la réalisation chargée.
const form = reactive({
    type: '',
    nom: '',
    description: '',
    date_debut: '',
    date_fin: '',
    source: '',
    competencesSelect: []
})

// Changer de bloc réinitialise le filtre de catégorie pour éviter une sélection incohérente.
watch(blocSelectionne, () => {
    categorieSelectionnee.value = ''
})

const listeBlocsPrincipaux = computed(() => {
    return listeCategories.value.filter((categorie) => categorie.id_categorie1 === null)
})

const listeSousCategories = computed(() => {
    let resultat = listeCategories.value.filter((categorie) => categorie.id_categorie1 !== null)

    if (blocSelectionne.value !== '') {
        resultat = resultat.filter(
            (categorie) => categorie.id_categorie1 === blocSelectionne.value
        )
    }

    return resultat
})

// Ajoute les informations de catégorie aux compétences pour la recherche et l'affichage.
const competencesFiltrees = computed(() => {
    let resultat = listeCompetences.value.map((competence) => {
        const sousCategorie = listeCategories.value.find(
            (categorie) => categorie.id_categorie === competence.id_categorie
        )

        let codeSousCategorie = ''
        let nomSousCategorie = 'Non classée'
        let idBlocParent = null

        if (sousCategorie) {
            codeSousCategorie = sousCategorie.code
            nomSousCategorie = sousCategorie.nom

            if (sousCategorie.id_categorie1 !== null) {
                idBlocParent = sousCategorie.id_categorie1
            }
        }

        return {
            ...competence,
            code_sous_categorie: codeSousCategorie,
            nom_sous_categorie: nomSousCategorie,
            id_bloc_parent: idBlocParent
        }
    })

    if (categorieSelectionnee.value !== '') {
        resultat = resultat.filter(
            (competence) => competence.id_categorie === categorieSelectionnee.value
        )
    } else if (blocSelectionne.value !== '') {
        resultat = resultat.filter(
            (competence) => competence.id_bloc_parent === blocSelectionne.value
        )
    }

    if (recherche.value !== '') {
        const terme = recherche.value.toLowerCase()
        resultat = resultat.filter((competence) => {
            let code = ''
            let nom = ''
            let categorie = ''

            if (competence.code) {
                code = competence.code.toLowerCase()
            }

            if (competence.nom) {
                nom = competence.nom.toLowerCase()
            }

            if (competence.nom_sous_categorie) {
                categorie = competence.nom_sous_categorie.toLowerCase()
            }

            return code.includes(terme) || nom.includes(terme) || categorie.includes(terme)
        })
    }

    // Le tri numérique place les codes dans l'ordre attendu (1.2 avant 1.10).
    resultat.sort((a, b) => {
        if (!a.code) return 1
        if (!b.code) return -1
        return a.code.localeCompare(b.code, undefined, { numeric: true })
    })

    return resultat
})

// Charge la réalisation, ses compétences existantes et les référentiels du formulaire.
onMounted(async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser()

    if (authError) {
        erreurChargement.value = 'Impossible de vérifier votre session : ' + authError.message
        chargement.value = false
        return
    }

    if (!authData.user) {
        erreurChargement.value = 'Aucun utilisateur connecté.'
        chargement.value = false
        return
    }

    utilisateur.value = authData.user

    // Le filtre par utilisateur limite l'édition aux réalisations du collaborateur connecté.
    const { data: situationData, error: situationError } = await supabase
        .from('situation')
        .select('*')
        .eq('id_situation', route.params.id)
        .eq('id_utilisateur', utilisateur.value.id)
        .maybeSingle()

    if (situationError) {
        erreurChargement.value = 'Impossible de charger la réalisation : ' + situationError.message
        chargement.value = false
        return
    }

    if (!situationData) {
        erreurChargement.value = 'Réalisation introuvable.'
        chargement.value = false
        return
    }

    realisation.value = situationData

    const { data: categoriesData, error: categoriesError } = await supabase
        .from('categorie')
        .select('*')

    if (categoriesError) {
        erreurChargement.value = 'Impossible de charger les catégories : ' + categoriesError.message
        chargement.value = false
        return
    }

    listeCategories.value = categoriesData

    const { data: competencesData, error: competencesError } = await supabase
        .from('competence')
        .select('*')

    if (competencesError) {
        erreurChargement.value = 'Impossible de charger les compétences : ' + competencesError.message
        chargement.value = false
        return
    }

    listeCompetences.value = competencesData

    // La table valider contient les compétences déjà associées à cette réalisation.
    const { data: liaisons, error: liaisonsError } = await supabase
        .from('valider')
        .select('id_competence')
        .eq('id_situation', situationData.id_situation)

    if (liaisonsError) {
        erreurChargement.value = 'Impossible de charger les compétences associées : ' + liaisonsError.message
        chargement.value = false
        return
    }

    competencesInitiales.value = liaisons.map((liaison) => liaison.id_competence)

    // Ces valeurs alimentent les champs avant que le formulaire soit affiché.
    form.type = situationData.type
    form.nom = situationData.nom
    form.description = situationData.description
    form.date_debut = ''
    if (situationData.date_debut) {
        form.date_debut = String(situationData.date_debut).slice(0, 10)
    }

    form.date_fin = ''
    if (situationData.date_fin) {
        form.date_fin = String(situationData.date_fin).slice(0, 10)
    }

    form.source = situationData.source || ''
    form.competencesSelect = [...competencesInitiales.value]

    chargement.value = false
})

const enregistrerModifications = async () => {
    if (enregistrement.value) return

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
        erreurEnregistrement.value = validation.error.issues[0].message
        return
    }

    enregistrement.value = true

    try {
        const competenceIds = Array.from(
            new Set(validation.data.competencesSelect.map((id) => Number(id)))
        )

        const { data: idSituationModifiee, error: rpcError } = await supabase.rpc(
            'modifier_realisation_atomique',
            {
                p_id_situation: Number(route.params.id),
                p_nom: validation.data.nom,
                p_description: validation.data.description,
                p_date_debut: validation.data.date_debut,
                p_date_fin: validation.data.date_fin || null,
                p_type: validation.data.type,
                p_source: validation.data.source || '',
                p_competence_ids: competenceIds
            }
        )

        if (rpcError) {
            erreurEnregistrement.value =
                'Impossible de modifier la réalisation (les données initiales ont été conservées) : ' +
                rpcError.message
            return
        }

        competencesInitiales.value = [...competenceIds]

        await router.push({
            name: 'voir-realisation',
            params: { id: idSituationModifiee || route.params.id }
        })
    } catch (err) {
        erreurEnregistrement.value =
            'Une erreur inattendue est survenue lors de la modification.'
    } finally {
        enregistrement.value = false
    }
}
</script>

<template>
    <div>
        <div class="sc-entete-page">
            <div>
                <p class="sc-surtitre">Modifier une réalisation</p>
                <h1 class="sc-h1">{{ realisation ? realisation.nom : 'Modifier une réalisation' }}</h1>
            </div>
        </div>

        <p v-if="chargement" class="sc-texte-2">Chargement de la réalisation…</p>

        <div v-else-if="erreurChargement" class="sc-alerte sc-alerte--erreur" role="alert">
            <Icone nom="erreur" />
            <div>{{ erreurChargement }}</div>
        </div>

        <form v-else-if="realisation" class="sc-pile" novalidate @submit.prevent="enregistrerModifications">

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
                            <span class="sc-carte-choix__icone"><Icone nom="mallette" /></span>
                            <span class="sc-carte-choix__titre">Professionnelle</span>
                            <span class="sc-carte-choix__coche"><Icone nom="check" /></span>
                        </label>

                        <label class="sc-carte-choix" title="Projet perso, cours, veille technologique">
                            <input type="radio" value="Personnelle" v-model="form.type" required />
                            <span class="sc-carte-choix__icone"><Icone nom="utilisateur" /></span>
                            <span class="sc-carte-choix__titre">Personnelle</span>
                            <span class="sc-carte-choix__coche"><Icone nom="check" /></span>
                        </label>
                    </div>

                    <div class="sc-champ">
                        <label class="sc-label" for="nom">Nom de la réalisation</label>
                        <input id="nom" class="sc-input" type="text" v-model="form.nom" required />
                    </div>

                    <div class="sc-champ">
                        <label class="sc-label" for="description">Description</label>
                        <textarea id="description" class="sc-input" v-model="form.description" rows="3" required></textarea>
                    </div>

                    <div class="sc-grille">
                        <div class="sc-champ">
                            <label class="sc-label" for="date-debut">Début</label>
                            <input id="date-debut" class="sc-input" type="date" v-model="form.date_debut" required />
                        </div>
                        <div class="sc-champ">
                            <label class="sc-label" for="date-fin">Fin <span class="sc-label__note">optionnel</span></label>
                            <input id="date-fin" class="sc-input" type="date" v-model="form.date_fin" />
                        </div>
                    </div>

                    <div class="sc-champ">
                        <label class="sc-label" for="source">Source <span class="sc-label__note">optionnel</span></label>
                        <div class="sc-input-icone">
                            <Icone nom="lien" />
                            <input id="source" class="sc-input" type="text" v-model="form.source" placeholder="Lien, entreprise ou cours" />
                        </div>
                    </div>
                </section>

                <!-- Colonne droite : les compétences, avec recherche et doubles filtres -->
                <section class="sc-form-colonne">
                    <h2 class="sc-h3 sc-form-colonne__titre"><span class="sc-form-colonne__num">02</span>Compétences mobilisées</h2>

                    <div class="sc-input-icone">
                        <Icone nom="recherche" />
                        <input
                            class="sc-input"
                            type="search"
                            v-model="recherche"
                            placeholder="Rechercher par code, nom ou catégorie"
                            aria-label="Rechercher une compétence"
                        />
                    </div>

                    <div class="sc-grille">
                        <select class="sc-input" v-model="blocSelectionne" aria-label="Filtrer par bloc">
                            <option value="">Tous les blocs</option>
                            <option v-for="bloc in listeBlocsPrincipaux" :key="bloc.id_categorie" :value="bloc.id_categorie">
                                Bloc {{ bloc.code }} : {{ bloc.nom }}
                            </option>
                        </select>

                        <select class="sc-input" v-model="categorieSelectionnee" aria-label="Filtrer par catégorie">
                            <option value="">Toutes les catégories</option>
                            <option v-for="categorie in listeSousCategories" :key="categorie.id_categorie" :value="categorie.id_categorie">
                                {{ categorie.code }} - {{ categorie.nom }}
                            </option>
                        </select>
                    </div>

                    <!-- Liste des compétences : elle défile à l'intérieur de la colonne -->
                    <div class="sc-defilement">
                        <p v-if="competencesFiltrees.length === 0" class="sc-defilement__vide">
                            Aucune compétence ne correspond à ces filtres.
                        </p>

                        <label v-for="competence in competencesFiltrees" :key="competence.id_competence" class="sc-choix">
                            <input type="checkbox" :value="competence.id_competence" v-model="form.competencesSelect" />
                            <span class="sc-comp" :class="'sc-comp--b' + String(competence.code).charAt(0)">{{ competence.code }}</span>
                            <span>
                                <span class="sc-competence__titre">{{ competence.nom }}</span><br />
                                <span class="sc-texte-2">{{ competence.code_sous_categorie }} {{ competence.nom_sous_categorie }}</span>
                            </span>
                        </label>
                    </div>
                </section>

            </div>

            <!-- Barre d'envoi (reste visible en bas de l'écran si la page défile) -->
            <div class="sc-barre-actions">
                <span class="sc-barre-actions__info"><strong>{{ form.competencesSelect.length }}</strong> <span class="sc-masque-mobile">compétence(s) </span>sélectionnée(s)</span>
                <button type="submit" class="sc-btn sc-btn--accent" :disabled="enregistrement" :aria-busy="enregistrement">
                    <span v-if="enregistrement" class="sc-chargement"></span>
                    <Icone v-else nom="check" />
                    <span>{{ enregistrement ? 'Enregistrement…' : 'Enregistrer' }}<span v-if="!enregistrement" class="sc-masque-mobile"> les modifications</span></span>
                </button>
            </div>

        </form>
    </div>
</template>