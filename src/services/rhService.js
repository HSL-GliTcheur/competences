import { supabase } from "@/lib/supabase";  
// récup tous les collaborateurs avec les id des compéences validées

export async function getCollaborateursAvecCompetences() {
    const { data, error } = await supabase.rpc('get_collaborateurs_competences')

    if (error) {
        throw error
    }
    return data
}

// récup le référentiel : compétences + catégories

export async function getReferentiel() {
    const [resCompetences, resCategories] = await Promise.all([
        supabase.from('competence').select('id_competence, code, nom, id_categorie'),
        supabase.from('categorie').select('id_categorie, code, nom_categorie1')
    ])
    
    if (resCompetences.error) {
        throw resCompetences.error
    }
    if (resCategories.error) {
        throw resCategories.error
    }

    return {
        competences: resCompetences.data,
        categories: resCategories.data
    }
}

// Récupérer les collaborateurs sans les membres du pôle RH

export async function getCollaborateurs() {
    const { data, error } = await supabase.rpc('get_collaborateurs_recherche')

    if (error) {
        throw error
    }
    return data
}