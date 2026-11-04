<script setup>
import { ref, onMounted } from 'vue'
import { supabase } from './supabase'

const status = ref('Connexion à Supabase en cours...')
const errorDetails = ref('')

onMounted(async () => {
  try {
    // Tente de récupérer les sessions ou le statut auth Supabase
    const { data, error } = await supabase.auth.getSession()
    if (error) {
      status.value = 'Erreur lors du test Supabase'
      errorDetails.value = error.message
    } else {
      status.value = 'Connecté avec succès au Supabase de l\'équipe !'
    }
  } catch (err) {
    status.value = 'Impossible d\'atteindre le serveur'
    errorDetails.value = err.message
  }
})
</script>

<template>
  <div style="padding: 2rem; font-family: sans-serif;">
    <h1>Projet COMPETENCES</h1>
    <p><strong>Statut :</strong> {{ status }}</p>
    <p v-if="errorDetails" style="color: red;">{{ errorDetails }}</p>
  </div>
</template>