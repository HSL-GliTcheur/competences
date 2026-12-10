import { createRouter, createWebHistory } from "vue-router"
import { supabase } from '../lib/supabase'

import LoginView from "@/views/auth/LoginView.vue"
import Dashboard from "@/components/Dashboard.vue"

import RhDashboard from "@/views/rh-dashboard/Dashboard.vue"
import Collaborateurs from "@/views/rh-dashboard/Collaborateurs.vue"
import NewCollaborateur from "@/views/rh-dashboard/NewCollaborateur.vue"
import Portfolio from "@/views/rh-dashboard/Portfolio.vue"
import Synthese from "@/views/rh-dashboard/Synthese.vue"
import Bilan from "@/views/rh-dashboard/Bilan.vue"
import RechercheFiltres from "@/views/rh-dashboard/Recherche-filtres.vue"
import CompetencesAttendues from "@/views/rh-dashboard/CompetencesAttendues.vue"

import Realisations from "@/views/Realisations/Realisations.vue"
import VoirRealisation from "@/views/Realisations/voirRealisation.vue"
import ModifierRealisation from "@/views/Realisations/modifierRealisation.vue"
import FormulaireRealisation from "@/views/Realisations/FormulaireRealisation.vue"


// Replace these imports with your real components
import Competences from "@/components/Competences.vue"
import Profil from "@/components/Profil.vue"
import SuiviCompetence from "@/views/SuiviCompetence.vue"

const routes = [
  {
    path: '/',
    redirect: '/login'
  },

  {
    path: '/login',
    name: 'login',
    component: LoginView,
    meta: {
      guestOnly: true
    }
  },

  // ? collaborateur routes
  {
    path: '/collaborateur',
    name: 'collaborateur-dashboard',
    component: Dashboard,
    meta: {
      requiresAuth: true,
      roles: ['collaborateur']
    }
  },
  {
    path: '/competences',
    name: 'competences',
    component: Competences,
    meta: {
      requiresAuth: true
    }
  },
  {
    path: '/collaborateur/realisations',
    name: 'realisations',
    component: Realisations,
    meta: {
      requiresAuth: true,
      roles: ['collaborateur']
    }
  },
  {
    path: '/collaborateur/realisation/:id',
    name: 'voir-realisation',
    component: VoirRealisation,
    meta: {
      requiresAuth: true,
      roles: ['collaborateur']
    }
  },
  {
    path: '/collaborateur/realisation/:id/modifier',
    name: 'modifier-realisation',
    component: ModifierRealisation,
    meta: {
      requiresAuth: true,
      roles: ['collaborateur']
    }
  },
  {
    path: '/collaborateur/newrealisations',
    name: 'newrealisations',
    component: FormulaireRealisation,
    meta: {
      requiresAuth: true,
      roles: ['collaborateur']
    }
  },
  {
    path: '/collaborateur/SuiviCompetence',
    name: 'SuiviCompetence',
    component: SuiviCompetence,
    meta: {
      requiresAuth: true,
      roles: ['collaborateur']
    }
  },

  //? RH routes
  {
    path: '/rh',
    name: 'rh-dashboard',
    component: RhDashboard,
    meta: {
      requiresAuth: true,
      roles: ['rh']
    }
  },
  {
    path: '/rh/collaborateur',
    name: 'rh-collaborateurs',
    component: Collaborateurs,
    meta: {
      requiresAuth: true,
      roles: ['rh']
    }
  },
  {
    path: '/rh/collaborateur/:id',
    name: 'rh-portfolio',
    component: Portfolio,
    meta: {
      requiresAuth: true,
      roles: ['rh']
    }
  },
  {
    path: '/rh/synthese',
    name: 'rh-synthese',
    component: Synthese,
    meta: {
      requiresAuth: true,
      roles: ['rh']
    }
  }, 
  {
    path: '/rh/recherche-filtres',
    name: 'rh-recherche-filtres',
    component: RechercheFiltres,
    meta: {
      requiresAuth: true,
      roles: ['rh']
    }
  },
  {
    path: '/rh/bilan',
    name: 'rh-bilan',
    component: Bilan,
    meta: {
      requiresAuth: true,
      roles: ['rh']
    }
  },
  {
    path: '/rh/newcollaborateur',
    name: 'rh-new-collaborateur',
    component: NewCollaborateur,
    meta: {
      requiresAuth: true,
      roles: ['rh']
    }
  },

  {
    path: '/rh/competences-attendues',
    name: 'rh-competences-attendues',
    component: CompetencesAttendues,
    meta: {
      requiresAuth: true,
      roles: ['rh']
    }
  },

  {
    path: '/profil',
    name: 'profil',
    component: Profil,
    meta: {
      requiresAuth: true
    }
  }
]

const roleHomeRoutes = {
  collaborateur: '/collaborateur',
  rh: '/rh'
}

const router = createRouter({
  history: createWebHistory(),
  routes
})

// Ce garde protège la navigation côté client.
router.beforeEach(async (to) => {
  const sessionResult = await supabase.auth.getSession()
  const session = sessionResult.data.session
  let role = ''

  // Le rôle applicatif est fourni par Supabase dans user.role, pas dans user_metadata.role.
  if (session && session.user && session.user.role) {
    role = String(session.user.role).trim().toLowerCase()
  }

  // Seuls les rôles connus ont une page d'accueil de repli.
  let homeRoute = null
  if (Object.prototype.hasOwnProperty.call(roleHomeRoutes, role)) {
    homeRoute = roleHomeRoutes[role]
  }

  if (to.meta.guestOnly && session && homeRoute) {
    return homeRoute
  }

  if (to.meta.requiresAuth && !session) {
    return { name: 'login' }
  }

  // Chaque route avec meta.roles est réservée aux rôles de cette liste.
  if (to.meta.roles && !to.meta.roles.includes(role)) {
    if (homeRoute) {
      return homeRoute
    }

    return { name: 'login' }
  }

  return true
})

export default router