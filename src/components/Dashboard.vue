<script setup>
import { ref, onMounted, nextTick } from 'vue'
import { RouterLink } from 'vue-router'
import { supabase } from '../lib/supabase'
import Icone from './Icone.vue'
import Chart from 'chart.js/auto'

const nbCompetences = ref(null)
const nbCompetencesValidees = ref(null)
const competencesCamembert = ref([])
const evolutionTemporelle = ref([])

const chargementReferentiel = ref(true)
const chargementProgression = ref(true)
const erreurReferentiel = ref('')
const erreurProgression = ref('')

const canvasPie = ref(null)
const canvasLine = ref(null)
let pieInstance = null
let lineInstance = null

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

const dessinerGraphiques = async () => {
  await nextTick()

  if (pieInstance) {
    pieInstance.destroy()
    pieInstance = null
  }
  if (lineInstance) {
    lineInstance.destroy()
    lineInstance = null
  }

  if (canvasPie.value && competencesCamembert.value.length > 0) {
    pieInstance = new Chart(canvasPie.value, {
      type: 'doughnut',
      data: {
        labels: competencesCamembert.value.map((c) => c.label),
        datasets: [
          {
            label: 'Validations',
            data: competencesCamembert.value.map((c) => c.total),
            backgroundColor: [
              '#ff6384',
              '#ff9f40',
              '#ffcd56',
              '#4bc0c0',
              '#36a2eb',
              '#9966ff',
              '#c9cbcf'
            ]
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'left',
            align: 'center'
          }
        }
      }
    })
  }

  if (canvasLine.value && evolutionTemporelle.value.length > 0) {
    lineInstance = new Chart(canvasLine.value, {
      type: 'line',
      data: {
        labels: evolutionTemporelle.value.map((p) => p.date),
        datasets: [
          {
            label: 'Compétences du référentiel validées (cumul)',
            data: evolutionTemporelle.value.map((p) => p.totalCumule),
            borderColor: '#ff4d79',
            backgroundColor: 'rgba(255, 77, 121, 0.25)',
            pointBackgroundColor: '#ffffff',
            pointBorderColor: '#ff4d79',
            pointBorderWidth: 2,
            pointRadius: 5,
            tension: 0.35,
            fill: 'start'
          }
        ]
      },
      options: {
        responsive: true,
        scales: {
          y: {
            beginAtZero: true,
            ticks: { stepSize: 1 }
          }
        }
      }
    })
  }
}

const chargerTableauDeBord = async () => {
  chargementReferentiel.value = true
  chargementProgression.value = true
  erreurReferentiel.value = ''
  erreurProgression.value = ''

  // 1. Chargement indépendant du référentiel des compétences
  let compData = null
  try {
    compData = await fetchAllRows(() =>
      supabase.from('competence').select('id_competence, code, nom')
    )
    nbCompetences.value = compData.length
  } catch (err) {
    nbCompetences.value = null
    erreurReferentiel.value =
      'Impossible de charger le référentiel des compétences : ' + traduireErreur(err)
  } finally {
    chargementReferentiel.value = false
  }

  // 2. Chargement indépendant de la progression du collaborateur connecté
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError) throw authError

    const userId = authData?.user?.id
    if (!userId) {
      throw new Error('session introuvable')
    }

    const mesSituations = await fetchAllRows(() =>
      supabase
        .from('situation')
        .select('id_situation, date_debut')
        .eq('id_utilisateur', userId)
        .order('date_debut', { ascending: true })
        .order('id_situation', { ascending: true })
    )

    if (mesSituations.length === 0) {
      nbCompetencesValidees.value = 0
      competencesCamembert.value = []
      evolutionTemporelle.value = []
    } else {
      const mesIdsSituations = mesSituations.map((s) => s.id_situation)
      const valData = []
      const chunkSize = 200

      for (let i = 0; i < mesIdsSituations.length; i += chunkSize) {
        const chunkIds = mesIdsSituations.slice(i, i + chunkSize)
        const chunkRows = await fetchAllRows(() =>
          supabase
            .from('valider')
            .select('id_situation, id_competence')
            .in('id_situation', chunkIds)
        )
        valData.push(...chunkRows)
      }

      if (valData.length === 0) {
        nbCompetencesValidees.value = 0
        competencesCamembert.value = []
        evolutionTemporelle.value = []
      } else {
        const compteurParComp = {}
        valData.forEach((v) => {
          compteurParComp[v.id_competence] = (compteurParComp[v.id_competence] || 0) + 1
        })

        competencesCamembert.value = Object.entries(compteurParComp)
          .map(([idComp, total]) => {
            const comp = compData
              ? compData.find((c) => String(c.id_competence) === String(idComp))
              : null
            return {
              label: comp ? `${comp.code} - ${comp.nom}` : `Compétence #${idComp}`,
              code: comp ? comp.code : '',
              total
            }
          })
          .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))

        const compParSituation = {}
        valData.forEach((v) => {
          if (!compParSituation[v.id_situation]) {
            compParSituation[v.id_situation] = []
          }
          compParSituation[v.id_situation].push(v.id_competence)
        })

        const competencesDejaValidees = new Set()
        const pointsParDate = {}

        mesSituations.forEach((sit) => {
          const dateCle = sit.date_debut || 'Sans date'
          const comps = compParSituation[sit.id_situation] || []

          comps.forEach((idComp) => {
            competencesDejaValidees.add(String(idComp))
          })

          pointsParDate[dateCle] = competencesDejaValidees.size
        })

        nbCompetencesValidees.value = competencesDejaValidees.size
        evolutionTemporelle.value = Object.entries(pointsParDate).map(([date, totalCumule]) => ({
          date,
          totalCumule
        }))
      }
    }
  } catch (err) {
    nbCompetencesValidees.value = null
    competencesCamembert.value = []
    evolutionTemporelle.value = []
    erreurProgression.value =
      'Impossible de charger vos statistiques de progression : ' + traduireErreur(err)
  } finally {
    chargementProgression.value = false
  }

  await dessinerGraphiques()
}

onMounted(chargerTableauDeBord)
</script>

<template>
  <div class="sc-pile sc-pile--large">

    <!-- Bandeau d'accueil -->
    <section class="sc-bandeau">
      <div>
        <p class="sc-surtitre">Espace collaborateur</p>
        <h1 class="sc-h1">Bienvenue sur votre espace <span class="sc-marque--plein">Compétences</span></h1>
        <p class="sc-bandeau__texte">
          Consultez l'avancement de vos compétences BTS SIO et gérez vos réalisations professionnelles.
        </p>
        <div class="sc-ligne">
          <RouterLink class="sc-btn sc-btn--accent" to="/collaborateur/newrealisations">
            <Icone nom="plus" />
            Nouvelle réalisation
          </RouterLink>
          <RouterLink class="sc-btn sc-btn--clair" to="/competences">
            Voir les compétences
            <Icone nom="fleche" />
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- Statistiques -->
    <div class="sc-grille">
      <article class="sc-stat">
        <div class="sc-stat__haut">
          <span>Compétences du référentiel</span>
          <span class="sc-stat__icone"><Icone nom="cible" /></span>
        </div>
        <div class="sc-stat__chiffre" :class="{ 'sc-stat__chiffre--indisponible': erreurReferentiel }">
          <template v-if="chargementReferentiel">…</template>
          <template v-else-if="erreurReferentiel">Indisponible</template>
          <template v-else>{{ nbCompetences }}</template>
        </div>
        <div class="sc-stat__pied">
          <template v-if="erreurReferentiel">
            <span>{{ erreurReferentiel }}</span>
            <button type="button" class="sc-btn sc-btn--contour sc-btn--petit" @click="chargerTableauDeBord">
              Réessayer
            </button>
          </template>
          <template v-else>Compétences disponibles</template>
        </div>
      </article>

      <article class="sc-stat">
        <div class="sc-stat__haut">
          <span>Compétences validées</span>
          <span class="sc-stat__icone sc-stat__icone--vert"><Icone nom="dossier" /></span>
        </div>
        <div class="sc-stat__chiffre" :class="{ 'sc-stat__chiffre--indisponible': erreurProgression }">
          <template v-if="chargementProgression">…</template>
          <template v-else-if="erreurProgression">Indisponible</template>
          <template v-else>
            {{ nbCompetencesValidees }} / {{ erreurReferentiel || nbCompetences === null ? '—' : nbCompetences }}
          </template>
        </div>
        <div class="sc-stat__pied">
          <template v-if="erreurProgression">
            <span>{{ erreurProgression }}</span>
            <button type="button" class="sc-btn sc-btn--contour sc-btn--petit" @click="chargerTableauDeBord">
              Réessayer
            </button>
          </template>
          <template v-else>Compétences validées sur le référentiel</template>
        </div>
      </article>
    </div>

    <!-- Graphique 1 : Camembert des compétences validées -->
    <section class="sc-pile">
      <div class="sc-entete-section">
        <h2 class="sc-h3">Compétences validées</h2>
        <RouterLink class="sc-lien" to="/collaborateur/newrealisations">
          Nouvelle réalisation
          <Icone nom="fleche" taille="petite" />
        </RouterLink>
      </div>

      <p v-if="chargementProgression" class="sc-texte-2">Chargement des données…</p>

      <div v-else-if="erreurProgression" class="sc-alerte sc-alerte--erreur" role="alert">
        <Icone nom="erreur" />
        <div class="sc-pile">
          <span>{{ erreurProgression }}</span>
          <div>
            <button type="button" class="sc-btn sc-btn--contour sc-btn--petit" @click="chargerTableauDeBord">
              Réessayer
            </button>
          </div>
        </div>
      </div>

      <div v-else-if="competencesCamembert.length === 0" class="sc-vide">
        <Icone nom="calques" taille="grande" />
        <p class="sc-vide__titre">Aucune compétence validée pour le moment</p>
        <p>Ajoutez une réalisation pour voir la répartition de vos compétences validées.</p>
      </div>

      <div v-else class="sc-tableau-cadre" style="height: 340px;">
        <canvas ref="canvasPie"></canvas>
      </div>
    </section>

    <!-- Graphique 2 : Évolution temporelle des compétences validées -->
    <section class="sc-pile">
      <div class="sc-entete-section">
        <h2 class="sc-h3">Évolution temporelle des compétences validées</h2>
      </div>

      <p v-if="chargementProgression" class="sc-texte-2">Chargement des données…</p>

      <div v-else-if="erreurProgression" class="sc-alerte sc-alerte--erreur" role="alert">
        <Icone nom="erreur" />
        <div class="sc-pile">
          <span>{{ erreurProgression }}</span>
          <div>
            <button type="button" class="sc-btn sc-btn--contour sc-btn--petit" @click="chargerTableauDeBord">
              Réessayer
            </button>
          </div>
        </div>
      </div>

      <div v-else-if="evolutionTemporelle.length === 0" class="sc-vide">
        <Icone nom="calques" taille="grande" />
        <p class="sc-vide__titre">Aucune donnée temporelle disponible</p>
        <p>Ajoutez une réalisation avec une date pour suivre votre progression.</p>
      </div>

      <div v-else class="sc-tableau-cadre">
        <canvas ref="canvasLine"></canvas>
      </div>
    </section>

  </div>
</template>

<style scoped>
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
  font-size: 1.35rem;
  line-height: 1.3;
  color: var(--sc-rouge, #b91c1c);
}

.sc-stat__pied {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sc-2);
}
</style>