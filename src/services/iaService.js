import { supabase } from "../lib/supabase";

export async function envoieIARealisation(description, competences) {
    const { data, error } = await supabase.functions.invoke("ia-request", {
        body: {
            description,
            competences,
        },
    });

    if (error) throw error;

    if (!data.success) {
        throw new Error(data.error);
    }

    return data.reponse;
}
