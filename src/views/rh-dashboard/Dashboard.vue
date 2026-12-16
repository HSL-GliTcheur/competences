<script setup>
import { ref, onMounted, computed } from 'vue'
import { supabase } from '@/lib/supabase'
import Icone from '@/components/Icone.vue'
import RhNavBar from '@/components/RhNavBar.vue'

const colors = [
    'var(--sc-bleu)',
    'var(--sc-encre-2)',
    'var(--sc-vert)',
    'var(--sc-ambre)',
    'var(--sc-gris)'
]

const traduireErreur = (err) => {
    const msg = String(err?.message || err || '').toLowerCase()

    if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed')) {
        return 'échec de connexion au serveur.'
    }
    if (msg.includes('jwt') || msg.includes('session') || msg.includes('not authenticated')) {
        return 'session expirée ou non authentifiée.'
    }
    if (msg.includes('permission denied') || msg.includes('row-level security') || msg.includes('401') || msg.includes('403')) {
        return 'accès refusé aux données.'
    }
    if (msg.includes('timeout')) {
        return 'délai de réponse dépassé.'
    }
    return 'service temporairement indisponible.'
}

const fetchAllRows = async (buildQuery) => {
    const pageSize = 1000
    let from = 0
    const rows = []

    while (true) {
        const { data, error } = await buildQuery().range(from, from + pageSize - 1)
        if (error) throw error
        if (!data || data.length === 0) break
        rows.push(...data)
        if (data.length < pageSize) break
        from += pageSize
    }

    return rows
}

const getCollaboratorsCount = async () => {
    const card = statsCardsData.value[0]
    card.loading = true
    card.error = ''

    const { data, error } = await supabase.rpc('get_collaborators_count')

    if (error) {
        card.stat = 'Indisponible'
        card.error = traduireErreur(error)
        card.loading = false
        return
    }

    card.stat = data ?? 0
    card.loading = false
}

const getRealizationsCount = async () => {
    const card = statsCardsData.value[1]
    card.loading = true
    card.error = ''

    const { count, error } = await supabase
        .from('situation')
        .select('*', { count: 'exact', head: true })

    if (error) {
        card.stat = 'Indisponible'
        card.error = traduireErreur(error)
        card.loading = false
        return
    }

    card.stat = count ?? 0
    card.loading = false
}

const getCompetencesMobiliseesCount = async () => {
    const card = statsCardsData.value[2]
    card.loading = true
    card.error = ''

    try {
        const rows = await fetchAllRows(() =>
            supabase.from('valider').select('id_competence')
        )
        const competences = new Set(rows.map(item => item.id_competence))
        card.stat = competences.size
    } catch (err) {
        card.stat = 'Indisponible'
        card.error = traduireErreur(err)
    } finally {
        card.loading = false
    }
}

const getCompetencesAttenduesCount = async () => {
    const card = statsCardsData.value[3]
    card.loading = true
    card.error = ''

    const { count, error } = await supabase
        .from('competence')
        .select('*', { count: 'exact', head: true })
        .eq('attendue', true)

    if (error) {
        card.stat = 'Indisponible'
        card.error = traduireErreur(error)
        card.loading = false
        return
    }

    card.stat = count ?? 0
    card.loading = false
}

const statsCardsData = ref([
    {
        title: 'Collaborateurs',
        icon: 'utilisateurs',
        stat: '…',
        subtitle: 'Profils enregistrés',
        loading: true,
        error: '',
        retry: getCollaboratorsCount
    },
    {
        title: 'Réalisations',
        icon: 'dossier',
        stat: '…',
        subtitle: 'Toutes les réalisations',
        loading: true,
        error: '',
        retry: getRealizationsCount
    },
    {
        title: 'Compétences mobilisées',
        icon: 'medaille',
        stat: '…',
        subtitle: 'Compétences distinctes',
        loading: true,
        error: '',
        retry: getCompetencesMobiliseesCount
    },
    {
        title: 'Compétences attendues',
        icon: 'cible',
        stat: '…',
        subtitle: "Référentiel d'attentes",
        loading: true,
        error: '',
        retry: getCompetencesAttenduesCount
    }
])

const statsBars = ref([])
const loadingBars = ref(true)
const errorBars = ref('')

const getStatsBars = async () => {
    loadingBars.value = true
    errorBars.value = ''

    const { data, error } = await supabase.rpc('get_competences_stats')

    if (error) {
        statsBars.value = []
        errorBars.value = 'Impossible de charger les statistiques : ' + traduireErreur(error)
        loadingBars.value = false
        return
    }

    statsBars.value = (data || []).map((item, index) => ({
        title: item.title,
        amount: Number(item.amount),
        color: colors[index % colors.length]
    }))
    loadingBars.value = false
}

const maxAmount = computed(() => {
    return Math.max(
        1,
        ...statsBars.value.map(item => item.amount)
    )
})

const formatName = (name) => {
    return String(name || '')
        .replace(/[._-]/g, ' ')
        .split(' ')
        .filter(Boolean)
        .map(word =>
            word.charAt(0).toUpperCase() +
            word.slice(1).toLowerCase()
        )
        .join(' ')
}

const getInitials = (name) => {
    return name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map(word => word.charAt(0).toUpperCase())
        .join('')
}

const getDaysSince = (date) => {
    const now = new Date()
    const lastActivity = new Date(date)
    const difference = now - lastActivity

    return Math.max(
        0,
        Math.floor(difference / (1000 * 60 * 60 * 24))
    )
}

const collaborators = ref([])
const loadingCollaborators = ref(true)
const errorCollaborators = ref('')

const getActiveCollaborators = async () => {
    loadingCollaborators.value = true
    errorCollaborators.value = ''

    const { data, error } = await supabase.rpc('get_active_collaborators')

    if (error) {
        collaborators.value = []
        errorCollaborators.value = 'Impossible de charger les collaborateurs actifs : ' + traduireErreur(error)
        loadingCollaborators.value = false
        return
    }

    collaborators.value = (data || []).map((item, index) => {
        const name = formatName(item.name)

        return {
            id: item.id,
            name: name,
            initials: getInitials(name),
            realizations: Number(item.realizations),
            days: getDaysSince(item.last_activity),
            color: colors[index % colors.length]
        }
    })
    loadingCollaborators.value = false
}

onMounted(async () => {
    await Promise.all([
        getCollaboratorsCount(),
        getRealizationsCount(),
        getCompetencesMobiliseesCount(),
        getCompetencesAttenduesCount(),
        getStatsBars(),
        getActiveCollaborators()
    ])
})
</script>

<template>
    <div>
        <RhNavBar/>

        <!-- En-tête -->
        <div class="sc-entete-page">
            <div>
                <h1 class="sc-h1">Tableau de bord RH</h1>
                <p class="sc-texte-2">
                    Vue d'ensemble des collaborateurs et des compétences de l'organisation.
                </p>
            </div>

            <RouterLink to="/rh/collaborateur" class="sc-btn sc-btn--contour">
                <Icone nom="utilisateurs" />
                Voir les collaborateurs
            </RouterLink>
        </div>

        <div class="sc-pile sc-pile--large">

            <!-- Cartes statistiques -->
            <div class="sc-grille">
                <article v-for="card in statsCardsData" :key="card.title" class="sc-stat">
                    <div class="sc-stat__haut">
                        <span>{{ card.title }}</span>
                        <span class="sc-stat__icone"><Icone :nom="card.icon" /></span>
                    </div>
                    <div class="sc-stat__chiffre" :class="{ 'sc-stat__chiffre--indisponible': card.error }">
                        {{ card.loading ? '…' : card.stat }}
                    </div>
                    <div class="sc-stat__pied">
                        <template v-if="card.error">
                            <span>Données indisponibles : {{ card.error }}</span>
                            <button type="button" class="sc-btn sc-btn--contour sc-btn--petit" @click="card.retry()">
                                Réessayer
                            </button>
                        </template>
                        <template v-else>{{ card.subtitle }}</template>
                    </div>
                </article>
            </div>

            <div class="sc-grille sc-grille--large">

                <!-- Partie gauche : graphique -->
                <section class="sc-carte">
                    <div class="sc-carte__entete">
                        <div>
                            <h2 class="sc-h3">Compétences les plus mobilisées</h2>
                            <p class="sc-texte-2">Nombre d'utilisations des compétences par catégorie</p>
                        </div>
                        <span class="sc-tag">Vue globale</span>
                    </div>

                    <p v-if="loadingBars" class="sc-texte-2">Chargement des statistiques…</p>

                    <div v-else-if="errorBars" class="sc-alerte sc-alerte--erreur" role="alert">
                        <Icone nom="erreur" />
                        <div class="sc-pile">
                            <span>{{ errorBars }}</span>
                            <div>
                                <button type="button" class="sc-btn sc-btn--contour sc-btn--petit" @click="getStatsBars">
                                    Réessayer
                                </button>
                            </div>
                        </div>
                    </div>

                    <div v-else-if="statsBars.length > 0" class="barres">
                        <div v-for="{ title, color, amount } in statsBars" :key="title" class="barre">
                            <span class="barre__valeur">{{ amount }}</span>
                            <div class="barre__piste">
                                <div class="barre__colonne" :style="{
                                    backgroundColor: color,
                                    height: `${(amount / maxAmount) * 150}px`
                                }"></div>
                            </div>
                            <span class="barre__titre">{{ title }}</span>
                        </div>
                    </div>

                    <div v-else class="sc-vide">
                        <Icone nom="calques" taille="grande" />
                        <p class="sc-vide__titre">Aucune compétence mobilisée</p>
                    </div>
                </section>

                <!-- Partie droite : collaborateurs actifs -->
                <section class="sc-carte">
                    <div class="sc-carte__entete">
                        <div>
                            <h2 class="sc-h3">Collaborateurs actifs</h2>
                            <p class="sc-texte-2">Dernières connexions des collaborateurs</p>
                        </div>
                        <RouterLink to="/rh/collaborateur" class="sc-lien">
                            Voir tout
                            <Icone nom="fleche" taille="petite" />
                        </RouterLink>
                    </div>

                    <p v-if="loadingCollaborators" class="sc-texte-2">Chargement des collaborateurs…</p>

                    <div v-else-if="errorCollaborators" class="sc-alerte sc-alerte--erreur" role="alert">
                        <Icone nom="erreur" />
                        <div class="sc-pile">
                            <span>{{ errorCollaborators }}</span>
                            <div>
                                <button type="button" class="sc-btn sc-btn--contour sc-btn--petit" @click="getActiveCollaborators">
                                    Réessayer
                                </button>
                            </div>
                        </div>
                    </div>

                    <ul v-else-if="collaborators.length > 0" class="sc-liste">
                        <li v-for="collaborator in collaborators" :key="collaborator.id" class="collaborateur">
                            <span class="sc-avatar" :style="{ backgroundColor: collaborator.color }">
                                {{ collaborator.initials }}
                            </span>

                            <div>
                                <div class="sc-competence__titre">{{ collaborator.name }}</div>
                                <div class="sc-texte-2">{{ collaborator.realizations }} réalisations</div>
                            </div>

                            <span class="sc-tag">
                                {{ collaborator.days === 0
                                    ? "Aujourd'hui"
                                    : `Il y a ${collaborator.days} jour(s)`
                                }}
                            </span>
                        </li>
                    </ul>

                    <div v-else class="sc-vide">
                        <Icone nom="utilisateurs" taille="grande" />
                        <p class="sc-vide__titre">Aucun collaborateur actif</p>
                    </div>
                </section>

            </div>
        </div>
    </div>
</template>

<style scoped>
/* Alignement des cartes KPI et du libellé Indisponible */
.sc-stat__haut {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--sc-2);
}

.sc-stat__icone {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
}

.sc-stat__chiffre--indisponible {
    font-size: 1.25rem;
    line-height: 1.3;
    color: var(--sc-rouge, #b91c1c);
}

.sc-stat__pied {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--sc-2);
}

/* Graphique en barres (propre à cette page) */
.barres {
    display: flex;
    gap: var(--sc-4);
    overflow-x: auto;
    padding-top: var(--sc-2);
}
.barre {
    flex: 1 0 64px;
    display: grid;
    justify-items: center;
    align-content: start;
    gap: var(--sc-2);
}
.barre__valeur { font: 700 18px var(--sc-police-titre); letter-spacing: -0.02em; }
.barre__piste { height: 150px; width: 100%; display: flex; align-items: flex-end; justify-content: center; }
.barre__colonne { width: 100%; max-width: 44px; min-height: 4px; border-radius: 4px 4px 0 0; }
.barre__titre { font-size: 12px; line-height: 1.3; color: var(--sc-gris); text-align: center; }

/* Ligne d'un collaborateur */
.collaborateur {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: var(--sc-3);
    padding: var(--sc-3) 0;
    border-bottom: 1px solid var(--sc-ligne);
}
.collaborateur:last-child { border-bottom: 0; }
</style>
