import * as z from "zod"

export const competenceSchema = z.object({
  code: z.string().trim().min(1, "Le code est obligatoire"),
  nom: z.string().trim().min(3, "Le nom doit contenir au moins 3 caractères"),
  id_categorie: z.number({ error: "Choisissez une catégorie" })
})