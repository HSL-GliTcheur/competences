<script setup>
import { ref, computed, watch, onUnmounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '@/lib/supabase'

import RhNavBar from '@/components/RhNavBar.vue'

import { folderIcon, usersIcon } from '@/assets/svg'

const route = useRoute()

// Données
const collaborator = ref(null)
const realizations = ref([])
const competences = ref([])

// États
const isLoading = ref(true)
const errorMessage = ref('')
const selectedRealization = ref(null)
const showAllRealizations = ref(false)

const colors = [
    '#405cf5',
    '#9061df',
    '#14b8a6',
    '#f5a623',
    '#ec4899'
]

let previousOverflow = ''
// Accessibilité de la modale
const modalRef = ref(null)
let elementOrigine = null
const SELECTEUR_FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'


// Formatage des informations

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

const getCollaboratorName = (user) => {
    const nom = user.nom?.trim() || ''
    const prenom = user.prenom?.trim() || ''

    if (nom || prenom) {
        return `${prenom} ${nom}`.trim()
    }

    if (user.email) {
        return formatName(user.email.split('@')[0])
    }

    return 'Collaborateur'
}

const getInitials = (name) => {
    return name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map(word => word.charAt(0).toUpperCase())
        .join('')
}

const formatDate = (date) => {
    if (!date) return 'Date non renseignée'

    return new Date(date + 'T00:00:00')
        .toLocaleDateString('fr-FR', {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
        })
}

// Récupération du profil

const getCollaboratorProfile = async (id) => {
    const { data, error } = await supabase
        .rpc('get_collaborator_profile', {
            p_user_id: id
        })

    if (error) throw error

    if (!data?.length) {
        throw new Error('Collaborateur introuvable.')
    }

    const user = data[0]
    const name = getCollaboratorName(user)

    return {
        ...user,
        name,
        initials: getInitials(name),
        realizations: Number(user.realizations),
        competences: Number(user.competences)
    }
}

// Récupération des réalisations

const getCollaboratorRealizations = async (id) => {
    const { data, error } = await supabase
        .rpc('get_collaborator_realizations', {
            p_user_id: id
        })

    if (error) throw error
    return data || []
}

// Récupération des compétences

const getCollaboratorCompetences = async (id) => {
    const { data, error } = await supabase
        .rpc('get_collaborator_competences', {
            p_user_id: id
        })

    if (error) throw error

    return (data || []).map((item, index) => ({
        ...item,
        mobilisees: Number(item.mobilisees),
        attendues: Number(item.attendues),
        percentage: Number(item.percentage),
        color: colors[index % colors.length]
    }))
}

// Réalisations visibles

const displayedRealizations = computed(() => {
    if (showAllRealizations.value) {
        return realizations.value
    }

    return realizations.value.slice(0, 4)
})

const toggleRealizations = () => {
    showAllRealizations.value =
        !showAllRealizations.value
}

// Affichage des détails

const openRealization = (realization, event) => {
    // On mémorise la carte d'origine pour lui rendre le focus à la fermeture
    elementOrigine = event?.currentTarget || document.activeElement
    selectedRealization.value = realization
}

const closeRealization = () => {
    selectedRealization.value = null
}

// Chargement du portfolio

let requestId = 0

const loadPortfolio = async () => {
    const currentRequest = ++requestId

    isLoading.value = true
    errorMessage.value = ''

    collaborator.value = null
    realizations.value = []
    competences.value = []
    selectedRealization.value = null
    showAllRealizations.value = false

    const id = route.params.id

    try {
        const [profile, realizationData, competenceData] =
            await Promise.all([
                getCollaboratorProfile(id),
                getCollaboratorRealizations(id),
                getCollaboratorCompetences(id)
            ])

        if (currentRequest !== requestId) return

        collaborator.value = profile
        realizations.value = realizationData
        competences.value = competenceData

    } catch (error) {
        if (currentRequest !== requestId) return

        console.error(error.message)

        errorMessage.value =
            error.message === 'Collaborateur introuvable.'
                ? error.message
                : 'Impossible de charger le portfolio.'

    } finally {
        if (currentRequest === requestId) {
            isLoading.value = false
        }
    }
}

const handleKeydown = (event) => {
    if (event.key === 'Escape') {
        closeRealization()
        return
    }

    // Piège à focus : Tab et Maj+Tab tournent en boucle dans la modale
    if (event.key !== 'Tab' || !modalRef.value) return

    const elements = [...modalRef.value.querySelectorAll(SELECTEUR_FOCUSABLE)]
    if (elements.length === 0) return

    const premier = elements[0]
    const dernier = elements[elements.length - 1]
    const actif = document.activeElement

    if (event.shiftKey && (actif === premier || !modalRef.value.contains(actif))) {
        event.preventDefault()
        dernier.focus()
    } else if (!event.shiftKey && (actif === dernier || !modalRef.value.contains(actif))) {
        event.preventDefault()
        premier.focus()
    }
}

// Rend le focus à la carte d'origine, ou à un élément de repli si elle a disparu
const rendreLeFocus = () => {
    if (elementOrigine && document.body.contains(elementOrigine)) {
        elementOrigine.focus()
    } else {
        const repli = document.querySelector('.realizations-list .realization')
            || document.querySelector('.back-btn')
        repli?.focus()
    }
    elementOrigine = null
}

// Chargement initial et changement de collaborateur
watch(
    () => route.params.id,
    loadPortfolio,
    { immediate: true }
)


watch(selectedRealization, async (value, oldValue) => {
    if (value && !oldValue) {
        previousOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        window.addEventListener('keydown', handleKeydown)

        // On attend que la modale soit dans la page pour y placer le focus
        await nextTick()
        modalRef.value?.querySelector(SELECTEUR_FOCUSABLE)?.focus()

    } else if (!value && oldValue) {
        document.body.style.overflow = previousOverflow
        window.removeEventListener('keydown', handleKeydown)

        await nextTick()
        rendreLeFocus()
    }
})

onUnmounted(() => {
    if (selectedRealization.value) {
        document.body.style.overflow = previousOverflow
    }

    window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
    <div class="rh-layout">

        <main class="main-content">

            <RhNavBar title="Portfolio collaborateur" />

            <section class="page-content">

                <!-- En-tête -->

                <div class="page-head">

                    <div>
                        <h1>Portfolio collaborateur</h1>

                        <p>
                            Consultez les réalisations et compétences
                            de ce collaborateur.
                        </p>
                    </div>

                    <RouterLink to="/rh/collaborateur" class="back-btn">
                        <span class="icon" v-html="usersIcon"></span>

                        Retour aux collaborateurs
                    </RouterLink>

                </div>

                <!-- Chargement -->

                <p v-if="isLoading" class="loading">
                    Chargement du portfolio...
                </p>

                <!-- Erreur -->

                <p v-else-if="errorMessage" class="error" role="alert">
                    {{ errorMessage }}
                </p>

                <div v-else-if="collaborator">

                    <!-- Profil -->

                    <div class="profile-card">

                        <div class="profile-info">

                            <div class="avatar">
                                {{ collaborator.initials }}
                            </div>

                            <div>
                                <h2>{{ collaborator.name }}</h2>

                                <p>
                                    {{ collaborator.email }}
                                    · Collaborateur
                                </p>
                            </div>

                        </div>

                        <div class="profile-stats">

                            <span class="badge realization-badge">
                                {{ collaborator.realizations }}
                                réalisations
                            </span>

                            <span class="badge competence-badge">
                                {{ collaborator.competences }}
                                compétences
                            </span>

                        </div>

                    </div>

                    <!-- Réalisations et compétences -->

                    <div class="portfolio-grid">

                        <!-- Réalisations -->

                        <div class="card">

                            <div class="card-header">

                                <h2>
                                    {{ showAllRealizations
                                        ? 'Toutes les réalisations'
                                        : 'Réalisations récentes'
                                    }}
                                </h2>

                                <button v-if="realizations.length > 4" class="text-btn" @click="toggleRealizations">
                                    {{ showAllRealizations
                                        ? 'Voir moins'
                                        : 'Voir tout →'
                                    }}
                                </button>

                            </div>

                            <div class="realizations-list">

                                <button v-for="realization in displayedRealizations" :key="realization.id_situation"
                                    class="realization" type="button" @click="openRealization(realization, $event)">

                                    <div class="realization-info">

                                        <div class="folder-icon" v-html="folderIcon"></div>

                                        <div class="realization-text">

                                            <strong>
                                                {{ realization.nom
                                                    || 'Sans titre'
                                                }}
                                            </strong>

                                            <p>
                                                {{ realization.description
                                                    || 'Aucune description'
                                                }}
                                            </p>

                                        </div>

                                    </div>

                                    <div class="realization-meta">

                                        <span class="badge type-badge">
                                            {{ realization.type
                                                || 'Autre'
                                            }}
                                        </span>

                                        <span class="date">
                                            {{ formatDate(
                                                realization.date_fin ||
                                                realization.date_debut
                                            ) }}
                                        </span>

                                    </div>

                                </button>

                                <p v-if="realizations.length === 0" class="empty">
                                    Aucune réalisation enregistrée.
                                </p>

                            </div>

                        </div>

                        <!-- Compétences -->

                        <div class="card">

                            <div class="card-header">
                                <h2>Compétences principales</h2>
                            </div>

                            <div class="competences-list">

                                <div v-for="competence in competences" :key="competence.id_categorie"
                                    class="competence">

                                    <div class="competence-header">

                                        <strong>
                                            {{ competence.title }}
                                        </strong>

                                        <span>
                                            {{ competence.percentage }} %
                                        </span>

                                    </div>

                                    <div class="progress-track" role="progressbar" :aria-label="competence.title"
                                        :aria-valuenow="competence.percentage" aria-valuemin="0" aria-valuemax="100">
                                        <div class="progress-bar" :style="{
                                            width: `${competence.percentage}%`,
                                            backgroundColor: competence.color
                                        }"></div>
                                    </div>

                                    <small>
                                        {{ competence.mobilisees }}
                                        /
                                        {{ competence.attendues }}
                                        compétences mobilisées
                                    </small>

                                </div>

                                <p v-if="competences.length === 0" class="empty">
                                    Aucune compétence mobilisée.
                                </p>

                            </div>

                            <p class="card-description">
                                Pourcentage de couverture du référentiel
                                par catégorie.
                            </p>

                        </div>

                    </div>

                    <!-- Détails d'une réalisation -->

                    <!-- Modal : détails d'une réalisation -->

                    <Teleport to="body">

                        <Transition name="modal">

                            <div v-if="selectedRealization" class="modal-overlay" @click.self="closeRealization">

                                <div ref="modalRef" class="realization-modal" role="dialog" aria-modal="true"
                                    aria-labelledby="realization-modal-title">

                                    <!-- En-tête -->

                                    <div class="modal-header">

                                        <div class="modal-title">

                                            <div class="modal-icon" v-html="folderIcon"></div>

                                            <div>
                                                <h2 id="realization-modal-title">
                                                    {{ selectedRealization.nom || 'Sans titre' }}
                                                </h2>

                                                <p>Détails de la réalisation</p>
                                            </div>

                                        </div>

                                        <button type="button" class="close-btn" aria-label="Fermer"
                                            @click="closeRealization">
                                            &times;
                                        </button>

                                    </div>

                                    <!-- Contenu -->

                                    <div class="modal-body" tabindex="0">

                                        <!-- Description -->

                                        <div class="modal-section">

                                            <h3>Description</h3>

                                            <p class="description">
                                                {{ selectedRealization.description
                                                    || 'Aucune description renseignée.'
                                                }}
                                            </p>

                                        </div>

                                        <!-- Informations générales -->

                                        <div class="modal-information">

                                            <div class="information-item">
                                                <span>Type</span>

                                                <strong>
                                                    {{ selectedRealization.type
                                                        || 'Non renseigné'
                                                    }}
                                                </strong>
                                            </div>

                                            <div class="information-item">
                                                <span>Source</span>

                                                <strong>
                                                    {{ selectedRealization.source
                                                        || 'Non renseignée'
                                                    }}
                                                </strong>
                                            </div>

                                            <div class="information-item">
                                                <span>Date de début</span>

                                                <strong>
                                                    {{ formatDate(
                                                        selectedRealization.date_debut
                                                    ) }}
                                                </strong>
                                            </div>

                                            <div class="information-item">
                                                <span>Date de fin</span>

                                                <strong>
                                                    {{ formatDate(
                                                        selectedRealization.date_fin
                                                    ) }}
                                                </strong>
                                            </div>

                                        </div>

                                        <!-- Compétences mobilisées -->

                                        <div class="modal-section">

                                            <h3>
                                                Compétences mobilisées

                                                <span class="skills-count">
                                                    {{ selectedRealization.competences.length }}
                                                </span>
                                            </h3>

                                            <div class="modal-skills">

                                                <div v-for="skill in selectedRealization.competences" :key="skill.id"
                                                    class="modal-skill">

                                                    <strong>{{ skill.code }}</strong>

                                                    <span>{{ skill.nom }}</span>

                                                </div>

                                                <p v-if="selectedRealization.competences.length === 0"
                                                    class="empty-message">
                                                    Aucune compétence associée.
                                                </p>

                                            </div>

                                        </div>

                                    </div>

                                    <!-- Pied de la modale -->

                                    <div class="modal-footer">

                                        <button type="button" class="modal-close-btn" @click="closeRealization">
                                            Fermer
                                        </button>

                                    </div>

                                </div>

                            </div>

                        </Transition>

                    </Teleport>

                </div>

            </section>

        </main>

    </div>
</template>

<style scoped>
.rh-layout {
    color: var(--sc-encre);
}

.page-head,
.profile-card,
.profile-info,
.profile-stats,
.card-header,
.realization,
.realization-info,
.realization-meta,
.competence-header {
    display: flex;
    align-items: center;
    gap: 12px;
}

.page-head,
.profile-card,
.card-header,
.realization,
.competence-header {
    justify-content: space-between;
}

.page-head {
    margin-bottom: 25px;
    flex-wrap: wrap;
}

.page-head h1 {
    font: 700 36px/1.1 var(--sc-police-titre);
    letter-spacing: -0.03em;
    margin: 0;
}

.page-head p,
.profile-info p {
    color: var(--sc-gris);
    font-size: 13px;
    margin: 8px 0;
}

/* Bouton retour */

.back-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 15px;
    border: 1.5px solid var(--sc-ligne-forte);
    border-radius: var(--sc-rayon);
    background: white;
    color: var(--sc-encre);
    text-decoration: none;
    font-size: 14px;
    font-weight: 600;
}

.icon {
    display: inline-flex;
}

/* Cartes */

.profile-card,
.card {
    background: white;
    border: 1px solid var(--sc-ligne);
    border-radius: var(--sc-rayon-lg);
    padding: var(--sc-5);
}

.profile-card {
    margin-bottom: 20px;
    flex-wrap: wrap;
}

.profile-info h2 {
    margin: 0;
    font: 700 22px var(--sc-police-titre);
}

.avatar {
    width: 42px;
    height: 42px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--sc-bleu-pale);
    color: var(--sc-bleu-fonce);
    border-radius: 50%;
    font: 600 14px var(--sc-police-code);
}

.badge {
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
}

.realization-badge {
    background: var(--sc-bleu-pale);
    color: var(--sc-bleu);
}

.competence-badge {
    background: var(--sc-vert-pale);
    color: var(--sc-vert);
}

.type-badge {
    background: var(--sc-bleu-pale);
    color: var(--sc-bleu-fonce);
}

/* Organisation du portfolio */

.portfolio-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px;
}

.card-header {
    margin-bottom: 22px;
}

.card-header h2 {
    margin: 0;
    font: 700 18px var(--sc-police-titre);
}

.text-btn {
    background: transparent;
    border: none;
    color: var(--sc-bleu);
    font-size: 12px;
    cursor: pointer;
}

/* Réalisations */

.realization {
    font-family: inherit;
    width: 100%;
    padding: 15px 0;
    border: none;
    border-bottom: 1px solid var(--sc-ligne);
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
}

.realization:last-child {
    border-bottom: none;
}

.realization:hover {
    background: var(--sc-champ);
}

.realization-info {
    min-width: 0;
}

.folder-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    background: var(--sc-bleu-pale);
    color: var(--sc-bleu);
    border-radius: 10px;
    flex-shrink: 0;
}

.realization-text {
    min-width: 0;
}

.realization strong {
    font-size: 13px;
}

.realization p {
    margin: 5px 0 0;
    font-size: 12px;
    color: var(--sc-gris);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    max-width: 230px;
}

.realization-meta {
    flex-shrink: 0;
}

.date {
    font-size: 11px;
    color: var(--sc-gris);
}

/* Compétences */

.competence {
    margin-bottom: 22px;
}

.competence-header {
    margin-bottom: 8px;
    font-size: 13px;
}

.competence-header span {
    color: var(--sc-gris);
}

.progress-track {
    height: 7px;
    background: var(--sc-ligne);
    border-radius: 10px;
    overflow: hidden;
}

.progress-bar {
    height: 100%;
    border-radius: 10px;
    transition: width 0.3s;
}

.competence small,
.card-description {
    font-size: 11px;
    color: var(--sc-gris);
}

.competence small {
    display: block;
    margin-top: 6px;
}

/* Détails d'une réalisation */

.realization-details {
    margin-top: 20px;
}

.details-info {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
    font-size: 13px;
}

.skills-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.skill-item {
    padding: 12px;
    background: var(--sc-champ);
    border-radius: 8px;
    font-size: 13px;
}

.skill-item strong {
    color: var(--sc-bleu);
    margin-right: 8px;
}

/* États */

.loading,
.empty {
    text-align: center;
    color: var(--sc-gris);
    padding: 25px;
}

.error {
    color: var(--sc-rouge);
    padding: 20px;
}

@media (max-width: 1100px) {
    .portfolio-grid {
        grid-template-columns: 1fr;
    }

    .realization {
        flex-wrap: wrap;
    }
}
/* Arrière-plan de la modale */

.modal-overlay {
    position: fixed;
    inset: 0;
    z-index: 9999;
    background: rgba(15, 23, 42, 0.55);
    backdrop-filter: blur(3px);

    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
}

/* Fenêtre modale */

.realization-modal {
    width: 100%;
    max-width: 720px;
    max-height: 85vh;

    display: flex;
    flex-direction: column;

    background: white;
    color: var(--sc-encre);
    border: 1.5px solid var(--sc-encre);
    border-radius: var(--sc-rayon-lg);
    box-shadow: 4px 4px 0 var(--sc-encre);
    overflow: hidden;
}

/* En-tête */

.modal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 15px;

    padding: 22px;
    border-bottom: 1px solid var(--sc-ligne);
}

.modal-title {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
}

.modal-title h2 {
    margin: 0;
    font: 700 22px var(--sc-police-titre);
    overflow-wrap: anywhere;
}

.modal-title p {
    margin: 5px 0 0;
    font-size: 13px;
    color: var(--sc-gris);
}

.modal-icon {
    width: 45px;
    height: 45px;
    background: var(--sc-bleu-pale);
    color: var(--sc-bleu);
    border-radius: 10px;
    flex-shrink: 0;

    display: flex;
    align-items: center;
    justify-content: center;
}

.close-btn {
    border: none;
    background: var(--sc-champ);
    color: var(--sc-gris);
    border-radius: 8px;
    width: 34px;
    height: 34px;
    font-size: 24px;
    cursor: pointer;
    flex-shrink: 0;
}

/* Contenu */

.modal-body {
    padding: 24px;
    overflow-y: auto;
}

.modal-section {
    margin-bottom: 24px;
}

.modal-section h3 {
    font-size: 15px;
    margin: 0 0 12px;
}

.description {
    font-size: 14px;
    line-height: 1.7;
    color: var(--sc-encre);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

/* Informations générales */

.modal-information {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 15px;
    margin-bottom: 25px;
}

.information-item {
    background: var(--sc-champ);
    padding: 14px;
    border-radius: 9px;
}

.information-item span {
    display: block;
    font-size: 12px;
    color: var(--sc-gris);
    margin-bottom: 6px;
}

.information-item strong {
    font-size: 14px;
    overflow-wrap: anywhere;
}

/* Compétences */

.skills-count {
    background: var(--sc-bleu-pale);
    color: var(--sc-bleu);
    padding: 4px 9px;
    margin-left: 6px;
    border-radius: 20px;
    font-size: 11px;
}

.modal-skills {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.modal-skill {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 13px;
    background: var(--sc-champ);
    border-radius: 8px;
    font-size: 13px;
}

.modal-skill strong {
    color: var(--sc-bleu);
    flex-shrink: 0;
}

.empty-message {
    color: var(--sc-gris);
    font-size: 13px;
    text-align: center;
}

/* Pied de la modale */

.modal-footer {
    display: flex;
    justify-content: flex-end;
    padding: 16px 22px;
    border-top: 1px solid var(--sc-ligne);
}

.modal-close-btn {
    border: none;
    background: var(--sc-bleu);
    color: white;
    border-radius: var(--sc-rayon);
    padding: 12px 24px;
    font: 600 14px var(--sc-police);
    cursor: pointer;
}

.modal-close-btn:hover {
    background: var(--sc-bleu-fonce);
}

/* Animation */

.modal-enter-active,
.modal-leave-active {
    transition: opacity 0.2s ease;
}

.modal-enter-active .realization-modal,
.modal-leave-active .realization-modal {
    transition: transform 0.2s ease;
}

.modal-enter-from,
.modal-leave-to {
    opacity: 0;
}

.modal-enter-from .realization-modal,
.modal-leave-to .realization-modal {
    transform: translateY(15px) scale(0.97);
}

@media (max-width: 600px) {
    .modal-information {
        grid-template-columns: 1fr;
    }

    .modal-body {
        padding: 16px;
    }
}
</style>