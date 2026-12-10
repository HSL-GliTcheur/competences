<script setup>
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { supabase } from '../../lib/supabase'
import { genererPortfolioPdf } from '@/services/portfolioPdfService'
import Icone from '@/components/Icone.vue'
import dejavuSansUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url'
import dejavuSansBoldUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url'

// ==================== Code déjà présent : gestion et affichage des réalisations ====================
const realisations = ref([])
const chargement = ref(true)
const erreur = ref('')

// --------------------------------------- Suppression ---------------------------------------
const erreurSuppression = ref('')
const suppressionEnCours = ref(false)

const supprimerRealisation = async (realisation) => {
    // Demande une confirmation avant toute suppression définitive.
    const confirmation = window.confirm(
        'Voulez-vous vraiment supprimer la réalisation "' + realisation.nom + '" ?'
    )

    if (!confirmation) {
        return
    }

    erreurSuppression.value = ''
    suppressionEnCours.value = true

    // Vérifie la session, puis confirme que la réalisation appartient à l'utilisateur connecté.
    const { data: authData, error: authError } = await supabase.auth.getUser()

    if (authError) {
        erreurSuppression.value = 'Impossible de vérifier votre session : ' + authError.message
        suppressionEnCours.value = false
        return
    }

    if (!authData.user) {
        erreurSuppression.value = 'Aucun utilisateur connecté.'
        suppressionEnCours.value = false
        return
    }

    const { data: realisationVerifiee, error: verificationError } = await supabase
        .from('situation')
        .select('id_situation')
        .eq('id_situation', realisation.id_situation)
        .eq('id_utilisateur', authData.user.id)
        .maybeSingle()

    if (verificationError) {
        erreurSuppression.value =
            'Impossible de vérifier la réalisation : ' + verificationError.message
        suppressionEnCours.value = false
        return
    }

    if (!realisationVerifiee) {
        erreurSuppression.value =
            'Cette réalisation est introuvable ou ne vous appartient pas.'
        suppressionEnCours.value = false
        return
    }

    // Supprime d'abord les associations pour respecter les clés étrangères éventuelles.
    const { error: liaisonsError } = await supabase
        .from('valider')
        .delete()
        .eq('id_situation', realisationVerifiee.id_situation)

    if (liaisonsError) {
        erreurSuppression.value =
            'Impossible de supprimer les compétences associées : ' + liaisonsError.message
        suppressionEnCours.value = false
        return
    }

    // Le filtre par utilisateur complète les règles RLS côté base de données.
    const { data: realisationSupprimee, error: suppressionError } = await supabase
        .from('situation')
        .delete()
        .eq('id_situation', realisationVerifiee.id_situation)
        .eq('id_utilisateur', authData.user.id)
        .select('id_situation')
        .maybeSingle()

    if (suppressionError) {
        erreurSuppression.value =
            'Les compétences ont été retirées, mais la réalisation n’a pas pu être supprimée : ' +
            suppressionError.message
        suppressionEnCours.value = false
        return
    }

    if (!realisationSupprimee) {
        erreurSuppression.value =
            'Les compétences ont été retirées, mais la réalisation n’a pas été supprimée.'
        suppressionEnCours.value = false
        return
    }

    // Retire la ligne du tableau uniquement après confirmation de la suppression en base.
    realisations.value = realisations.value.filter(
        (item) => item.id_situation !== realisationSupprimee.id_situation
    )
    suppressionEnCours.value = false
}

// --------------------------------------- Affichage ---------------------------------------

onMounted(async () => {
    // Récupère les informations de l'utilisateur actuellement connecté
    const { data: authData, error: authError } = await supabase.auth.getUser()

    // Si une erreur survient lors de la récupération de l'utilisateur ou si aucun utilisateur n'est connecté,
    // on affiche un message d'erreur et on arrête le chargement.
    if (authError) {
        erreur.value = 'Impossible de vérifier votre session : ' + authError.message
        chargement.value = false
        return
    }

    // Si aucun utilisateur n'est connecté, on affiche un message d'erreur et on arrête le chargement.
    if (!authData.user) {
        erreur.value = 'Aucun utilisateur connecté.'
        chargement.value = false
        return
    }

    // Récupère toutes les réalisations associées à l'utilisateur connecté
    const { data, error } = await supabase
        .from('situation')
        .select('*')
        .eq('id_utilisateur', authData.user.id)

    // Si il y a une erreur lors de la récupération des réalisations.
    if (error) {
        erreur.value = 'Impossible de charger les réalisations : ' + error.message
        chargement.value = false
        return
    }

    // Si tout se passe bien, on stocke les réalisations récupérées et on arrête le chargement.
    realisations.value = data
    chargement.value = false
})

// ===================================================================================================================================
// =============================================== Ajout : génération du portfolio PDF ===============================================
// ===================================================================================================================================
const exportEnCours = ref(false)
const erreurExport = ref('')

const exporterPortfolio = async () => {
    erreurExport.value = ''
    exportEnCours.value = true

    // Appelle la fonction PostgreSQL qui renvoie le referentiel et les realisations du collaborateur.
    const { data, error: erreurRpc } = await supabase.rpc('export_portfolio')

    if (erreurRpc) {
        erreurExport.value = 'Impossible de récupérer les données du portfolio : ' + erreurRpc.message
        exportEnCours.value = false
        return
    }

    // Verifie la forme du JSON renvoye avant de construire les tableaux.
    if (
        !data ||
        !Array.isArray(data.categories) ||
        !Array.isArray(data.competences) ||
        !Array.isArray(data.realisations)
    ) {
        erreurExport.value = 'La fonction export_portfolio a renvoyé des données incomplètes.'
        exportEnCours.value = false
        return
    }

    // Privilégie le profil renvoyé par le RPC, puis les métadonnées du compte Supabase.
    const { data: sessionData } = await supabase.auth.getUser()
    const metadata = sessionData?.user?.user_metadata || {}
    const profil = data.collaborateur || data.utilisateur || data.profil || {}

    const nom = String(profil.nom || metadata.nom || metadata.last_name || '').trim()
    const prenom = String(profil.prenom || metadata.prenom || metadata.first_name || '').trim()

    // Affiche le nom en majuscules, puis le prénom.
    const identiteCollaborateur = [
        nom.toLocaleUpperCase('fr-FR'),
        prenom
    ].filter(Boolean).join(' ') ||
        profil.nom_complet ||
        metadata.full_name ||
        'Collaborateur Inconnu'

    try {
        await genererPortfolioPdf(data, identiteCollaborateur, {
            regularFontUrl: dejavuSansUrl,
            boldFontUrl: dejavuSansBoldUrl
        })
    } catch (erreurGeneration) {
        let detailErreur = 'Erreur inconnue.'

        if (erreurGeneration instanceof Error) {
            detailErreur = erreurGeneration.message
        }

        erreurExport.value = 'La génération du PDF a échoué : ' + detailErreur
    } finally {
        exportEnCours.value = false
    }
}
</script>

<template>
    <div>
        <div class="sc-entete-page">
            <div>
                <p class="sc-surtitre">Réalisations</p>
                <h1 class="sc-h1">Mes réalisations</h1>
                <p class="sc-texte-2">Retrouvez, consultez et modifiez les réalisations que vous avez enregistrées.</p>
            </div>

            <div style="display: flex; gap: 0.75rem;">
                <RouterLink class="sc-btn sc-btn--accent" to="/collaborateur/newrealisations">
                    <Icone nom="plus" />
                    Nouvelle réalisation
                </RouterLink>
                <button class="sc-btn sc-btn--contour" type="button" :disabled="exportEnCours"
                    @click="exporterPortfolio">
                    <span v-if="exportEnCours">Génération du PDF...</span>
                    <span v-else>Exporter en PDF</span>
                </button>
            </div>
        </div>

        <p v-if="chargement" class="sc-texte-2">Chargement des réalisations…</p>

        <div v-else-if="erreur" class="sc-alerte sc-alerte--erreur" role="alert">
            <Icone nom="erreur" />
            <div>{{ erreur }}</div>
        </div>

        <div v-else class="sc-pile">
            <div v-if="erreurSuppression" class="sc-alerte sc-alerte--erreur" role="alert">
                <Icone nom="erreur" />
                <div>{{ erreurSuppression }}</div>
            </div>

            <div v-if="erreurExport" class="sc-alerte sc-alerte--erreur" role="alert">
                <Icone nom="erreur" />
                <div>{{ erreurExport }}</div>
            </div>

            <!-- Aucune réalisation -->
            <div v-if="realisations.length === 0" class="sc-vide">
                <Icone nom="dossier" taille="grande" />
                <p class="sc-vide__titre">Aucune réalisation trouvée</p>
                <p>Ajoutez votre première réalisation pour la relier aux compétences du référentiel.</p>
                <RouterLink class="sc-btn sc-btn--contour sc-btn--petit" to="/collaborateur/newrealisations">
                    <Icone nom="plus" />
                    Ajouter une réalisation
                </RouterLink>
            </div>

            <!-- Tableau des réalisations -->
            <div v-else class="sc-tableau-cadre">
                <table class="sc-tableau">
                    <thead>
                        <tr>
                            <th>Réalisation</th>
                            <th>Type</th>
                            <th>Période</th>
                            <th>Source</th>
                            <th class="realisations__col-actions">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="realisation in realisations" :key="realisation.id_situation">
                            <td class="realisations__col-nom">
                                <RouterLink class="realisations__nom"
                                    :to="{ name: 'voir-realisation', params: { id: realisation.id_situation } }">
                                    {{ realisation.nom }}
                                </RouterLink>
                                <span class="sc-texte-2 sc-tronque-2">{{ realisation.description }}</span>
                            </td>
                            <td>
                                <span class="sc-tag"
                                    :class="realisation.type === 'Professionnelle' ? 'sc-tag--bleu' : 'sc-tag--ambre'">
                                    {{ realisation.type }}
                                </span>
                            </td>
                            <td class="sc-code realisations__periode">
                                {{ realisation.date_debut }}<br />
                                <span class="sc-texte-2">→ {{ realisation.date_fin || 'en cours' }}</span>
                            </td>
                            <td class="sc-texte-2">{{ realisation.source || '—' }}</td>
                            <td>
                                <div class="realisations__actions">
                                    <RouterLink class="sc-btn sc-btn--discret sc-btn--petit"
                                        :to="{ name: 'voir-realisation', params: { id: realisation.id_situation } }"
                                        title="Voir les détails" aria-label="Voir les détails">
                                        <Icone nom="fleche" />
                                    </RouterLink>
                                    <RouterLink class="sc-btn sc-btn--discret sc-btn--petit"
                                        :to="{ name: 'modifier-realisation', params: { id: realisation.id_situation } }"
                                        title="Modifier" aria-label="Modifier">
                                        <Icone nom="crayon" />
                                    </RouterLink>
                                    <button type="button" class="sc-btn sc-btn--danger sc-btn--petit"
                                        :disabled="suppressionEnCours" title="Supprimer" aria-label="Supprimer"
                                        @click="supprimerRealisation(realisation)">
                                        <Icone nom="corbeille" />
                                    </button>
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    </div>
</template>

<style scoped>
/* Mise en page propre à cette page */
.realisations__col-nom {
    min-width: 260px;
    max-width: 420px;
}

.realisations__nom {
    display: block;
    margin-bottom: 2px;
    color: var(--sc-encre);
    font-weight: 600;
    text-decoration: none;
}

.realisations__nom:hover {
    color: var(--sc-bleu);
    text-decoration: underline;
    text-underline-offset: 3px;
}

.realisations__periode {
    white-space: nowrap;
}

.realisations__col-actions {
    text-align: right;
}

.realisations__actions {
    display: flex;
    justify-content: flex-end;
    gap: 4px;
}

.realisations__actions .sc-btn {
    width: 32px;
    padding: 0;
}
</style>
