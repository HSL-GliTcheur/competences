<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { supabase } from '@/lib/supabase'

import RhNavBar from '@/components/RhNavBar.vue'

// États de la page
const search = ref('')
const selectedFilter = ref('all')
const currentPage = ref(1)
const pageSize = ref(5)

const isLoading = ref(true)
const errorMessage = ref('')

const collaborators = ref([])


const sensSort = ref (-1)
const sortColonne = ref ('realizations')

const colors = [
    '#eadcff',
    '#ccf5ee',
    '#ffe4c4',
    '#fce0eb',
    '#dce5ff'
]

// 1. Formatage du nom

const formatName = (name) => {
    return name
        .replace(/[._-]/g, ' ')
        .split(' ')
        .filter(Boolean)
        .map(word =>
            word.charAt(0).toUpperCase() +
            word.slice(1).toLowerCase()
        )
        .join(' ')
}

// Récupérer le nom et le prénom
const getCollaboratorName = (user) => {
    const nom = user.nom?.trim() || ''
    const prenom = user.prenom?.trim() || ''

    if (nom || prenom) {
        return formatName(`${prenom} ${nom}`.trim())
    }

    if (user.name?.trim()) {
        return formatName(user.name)
    }

    // Si aucun nom n'existe, utiliser l'email
    if (user.email) {
        return formatName(user.email.split('@')[0])
    }

    return 'Collaborateur'
}

// 2. Génération des initiales

const getInitials = (name) => {
    return name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map(word => word.charAt(0).toUpperCase())
        .join('')
}

// 3. Récupération des collaborateurs

const getCollaborators = async () => {
    isLoading.value = true
    errorMessage.value = ''

    try {
        const { data, error } = await supabase
            .rpc('get_collaborators')

        if (error) {
            throw error
        }

        collaborators.value = data.map((item, index) => {
            const name = getCollaboratorName(item)

            return {
                id: item.id,
                name: name,
                initials: getInitials(name),
                email: item.email || '',
                realizations: Number(item.realizations),
                competences: Number(item.competences),
                color: colors[index % colors.length]
            }
        })

        currentPage.value = 1

    } catch (error) {
        console.error(error.message)

        errorMessage.value =
            'Impossible de récupérer les collaborateurs.'

    } finally {
        isLoading.value = false
    }
}

// 4. Recherche et filtres

const filteredCollaborators = computed(() => {
    const query = search.value.trim().toLowerCase()

    return collaborators.value.filter(collaborator => {

        const matchesSearch =
            collaborator.name.toLowerCase().includes(query) ||
            collaborator.email.toLowerCase().includes(query)

        const matchesFilter =
            selectedFilter.value === 'all' ||
            (
                selectedFilter.value === 'active' &&
                collaborator.realizations > 0
            ) ||
            (
                selectedFilter.value === 'inactive' &&
                collaborator.realizations === 0
            )

        return matchesSearch && matchesFilter
    })
})

// 5. Pagination

const totalPages = computed(() => {
    return Math.max(
        1,
        Math.ceil(
            filteredCollaborators.value.length / pageSize.value
        )
    )
})

const paginatedCollaborators = computed(() => {
    const start = (currentPage.value - 1) * pageSize.value
    const end = start + pageSize.value

    return collabSort.value.slice(start, end)
})

const nextPage = () => {
    if (currentPage.value < totalPages.value) {
        currentPage.value++
    }
}

const previousPage = () => {
    if (currentPage.value > 1) {
        currentPage.value--
    }
}

// 6. Réinitialisation des filtres

const resetFilters = () => {
    search.value = ''
    selectedFilter.value = 'all'
    currentPage.value = 1
}

// Retour à la première page après une recherche
watch([search, selectedFilter, pageSize, sensSort, sortColonne], () => {
    currentPage.value = 1
})

// 7. Chargement de la page

onMounted(() => {
    getCollaborators()
})

// 8. Trie des colonnes du tableau
const collabSort = computed (() => {
    return [...filteredCollaborators.value].sort((a, b) => {
        const va = a[sortColonne.value]
        const vb = b[sortColonne.value]
 
        if (typeof va === 'number') {
            return (va - vb) * sensSort.value
        }
        return va.localeCompare(vb, undefined, { numeric: true }) * sensSort.value
    })
})

function sortCollab(nom_colonne) {
    if (nom_colonne !== sortColonne.value) {
        sortColonne.value = nom_colonne;
        sensSort.value = -1;
    } else {
        sensSort.value = sensSort.value * -1
    }
}
</script>

<template>
    <div class="rh-layout">

        <main class="main-content">

            <RhNavBar title="Liste des collaborateurs" />

            <section class="page-content">

                <!-- En-tête -->
                <div class="page-head">
                    <h1>Liste des collaborateurs</h1>
                    <p>
                        Retrouvez les profils des collaborateurs enregistrés.
                    </p>
                </div>

                <div class="table-card">

                    <!-- Recherche et filtres -->
                    <div class="toolbar">

                        <input
                            v-model="search"
                            type="search"
                            placeholder="Rechercher un collaborateur..."
                        />

                        <div class="filters">

                            <select v-model="selectedFilter">
                                <option value="all">
                                    Tous les profils
                                </option>

                                <option value="active">
                                    Avec réalisations
                                </option>

                                <option value="inactive">
                                    Sans réalisations
                                </option>
                            </select>

                            <button
                                type="button"
                                @click="resetFilters"
                            >
                                <i class="bi bi-arrow-counterclockwise"></i>
                                Réinitialiser
                            </button>

                        </div>

                    </div>

                    <!-- Chargement -->
                    <p v-if="isLoading" class="loading">
                        Chargement des collaborateurs...
                    </p>

                    <!-- Gestion des erreurs -->
                    <p
                        v-else-if="errorMessage"
                        class="error"
                        role="alert"
                    >
                        {{ errorMessage }}
                    </p>

                    <!-- Tableau des collaborateurs -->
                    <div v-else class="table-wrapper">

                        <table>

                            <thead>
                                <tr>
                                    <th>Collaborateur</th>
                                    <th>E-mail</th>
                                    <th>
                                        <button
                                            type="button"
                                            class="sc-tableau__tri"
                                            :class="{ 'est-actif': sortColonne === 'code' }"
                                            @click="sortCollab('realizations')"
                                        >
                                            Réalisations
                                            <span class="sc-tableau__fleche" aria-hidden="true">{{ sensSort === 1 && sortColonne === 'realizations' ? '↑' : '↓' }}</span>
                                        </button>
                                    </th>
                                    <th>
                                        <button
                                            type="button"
                                            class="sc-tableau__tri"
                                            :class="{ 'est-actif': sortColonne === 'NbApparition' }"
                                            @click="sortCollab('competences')"
                                        >
                                            Compétences
                                            <span class="sc-tableau__fleche" aria-hidden="true">{{ sensSort === 1 && sortColonne === 'competences' ? '↑' : '↓' }}</span>
                                        </button>
                                    </th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>

                                <tr
                                    v-for="collaborator in paginatedCollaborators"
                                    :key="collaborator.id"
                                >

                                    <!-- Nom et avatar -->
                                    <td>
                                        <div class="collaborator-info">

                                            <span
                                                class="avatar"
                                                :style="{
                                                    backgroundColor: collaborator.color
                                                }"
                                            >
                                                {{ collaborator.initials }}
                                            </span>

                                            <strong>
                                                {{ collaborator.name }}
                                            </strong>

                                        </div>
                                    </td>

                                    <!-- Email -->
                                    <td>
                                        {{ collaborator.email }}
                                    </td>

                                    <!-- Réalisations -->
                                    <td>
                                        {{ collaborator.realizations }}
                                    </td>

                                    <!-- Compétences -->
                                    <td>
                                        <span class="competence-badge">
                                            {{ collaborator.competences }}
                                            compétences
                                        </span>
                                    </td>

                                    <!-- Portfolio -->
                                    <td>
                                        <RouterLink
                                            :to="`/rh/collaborateur/${collaborator.id}`"
                                            class="portfolio-btn"
                                        >
                                            <i class="bi bi-eye"></i>
                                            Voir le portfolio
                                        </RouterLink>
                                    </td>

                                </tr>

                                <!-- Aucun résultat -->
                                <tr v-if="filteredCollaborators.length === 0">
                                    <td colspan="5" class="empty">
                                        Aucun collaborateur trouvé.
                                    </td>
                                </tr>

                            </tbody>

                        </table>

                    </div>

                    <!-- Pagination -->
                    <div
                        v-if="!isLoading && !errorMessage"
                        class="table-footer"
                    >

                        <span>
                            {{ paginatedCollaborators.length }}
                            profils affichés sur
                            {{ filteredCollaborators.length }}
                        </span>

                        <div class="pagination">

                            <button
                                type="button"
                                :disabled="currentPage === 1"
                                @click="previousPage"
                            >
                                Précédent
                            </button>

                            <span>
                                Page {{ currentPage }} sur {{ totalPages }}
                            </span>

                            <button
                                type="button"
                                :disabled="currentPage >= totalPages"
                                @click="nextPage"
                            >
                                Suivant
                            </button>

                        </div>

                    </div>

                </div>

            </section>

        </main>

    </div>
</template>

<style scoped>
.rh-layout {
    color: var(--sc-encre);
}

/* En-tête */

.page-head h1 {
    font: 700 36px/1.1 var(--sc-police-titre);
    letter-spacing: -0.03em;
    margin: 0;
}

.page-head p {
    color: var(--sc-gris);
    font-size: 14px;
}

/* Conteneur principal */

.table-card {
    background: white;
    padding: var(--sc-5);
    margin-top: var(--sc-5);
    border: 1px solid var(--sc-ligne);
    border-radius: var(--sc-rayon-lg);
}

/* Recherche et filtres */

.toolbar,
.filters,
.table-footer,
.pagination {
    display: flex;
    align-items: center;
    gap: 12px;
}

.toolbar,
.table-footer {
    justify-content: space-between;
    flex-wrap: wrap;
}

.toolbar input,
select,
button,
.portfolio-btn {
    min-height: 40px;
    padding: 0 14px;
    border: 1.5px solid var(--sc-ligne-forte);
    border-radius: var(--sc-rayon);
    background: white;
    color: var(--sc-encre);
    font: 14px var(--sc-police);
}

.toolbar input {
    width: 320px;
    max-width: 100%;
    background: var(--sc-champ);
}

.toolbar input:focus,
select:focus {
    outline: none;
    border-color: var(--sc-bleu);
    box-shadow: 0 0 0 4px var(--sc-bleu-pale);
}

/* Tableau */

.table-wrapper {
    overflow-x: auto;
    margin-top: 20px;
    border: 1px solid var(--sc-ligne);
    border-radius: var(--sc-rayon);
}

table {
    width: 100%;
    border-collapse: collapse;
    text-align: left;
    font-size: 14px;
}

th {
    color: var(--sc-gris);
    font: 500 11.5px var(--sc-police-code);
    letter-spacing: .07em;
    text-transform: uppercase;
    white-space: nowrap;
}

th,
td {
    padding: 14px 16px;
    border-bottom: 1px solid var(--sc-ligne);
}

tbody tr:last-child td {
    border-bottom: none;
}

tbody tr:hover {
    background: var(--sc-champ);
}

/* Collaborateurs */

.collaborator-info {
    display: flex;
    align-items: center;
    gap: 12px;
}

.avatar {
    width: 38px;
    height: 38px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    font: 600 13px var(--sc-police-code);
    flex-shrink: 0;
}

.competence-badge {
    background: var(--sc-vert-pale);
    color: var(--sc-vert);
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 12px;
    white-space: nowrap;
}

/* Bouton portfolio */

.portfolio-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    text-decoration: none;
    white-space: nowrap;
    font-weight: 600;
}

.portfolio-btn:hover {
    background: var(--sc-bleu-pale);
    color: var(--sc-bleu-fonce);
}

/* Pagination */

.table-footer {
    margin-top: 18px;
    font-size: 13px;
    color: var(--sc-gris);
}

button {
    cursor: pointer;
}

button:hover:not(:disabled) {
    background: var(--sc-champ);
}

button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
}

/* États de la page */

.empty,
.loading {
    text-align: center;
    color: var(--sc-gris);
    padding: 25px;
}

.error {
    color: var(--sc-rouge);
    padding: 15px;
}
</style>