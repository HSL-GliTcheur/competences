export const genererPortfolioPdf = async (
    data,
    identiteCollaborateur,
    { regularFontUrl, boldFontUrl, download = true }
) => {
    const formaterDate = (date) => {
        if (!date) {
            return '—'
        }

        const dateLocale = new Date(String(date) + 'T00:00:00')

        if (Number.isNaN(dateLocale.getTime())) {
            return String(date)
        }

        return dateLocale.toLocaleDateString('fr-FR')
    }

    // Charge les dépendances uniquement si l'utilisateur demande l'export PDF.
    const { jsPDF } = await import('jspdf')

    const documentPdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4'
    })
    const largeurPage = documentPdf.internal.pageSize.getWidth()
    const hauteurPage = documentPdf.internal.pageSize.getHeight()

    // Intègre une police TTF pour conserver les accents dans tous les lecteurs PDF.
    const ajouterPolicePdf = async (urlPolice, nomFichier, style) => {
        const reponsePolice = await fetch(urlPolice)
        if (!reponsePolice.ok) {
            throw new Error('Impossible de charger la police du PDF.')
        }

        const octetsPolice = new Uint8Array(await reponsePolice.arrayBuffer())
        let donneesPolice = ''

        for (let debut = 0; debut < octetsPolice.length; debut += 32768) {
            const morceau = octetsPolice.subarray(
                debut,
                Math.min(debut + 32768, octetsPolice.length)
            )
            donneesPolice += String.fromCharCode(...morceau)
        }

        documentPdf.addFileToVFS(nomFichier, btoa(donneesPolice))
        documentPdf.addFont(nomFichier, 'PortfolioSans', style)
    }

    await ajouterPolicePdf(regularFontUrl, 'DejaVuSans.ttf', 'normal')
    await ajouterPolicePdf(boldFontUrl, 'DejaVuSans-Bold.ttf', 'bold')

    const marge = 7
    const largeurRealisation = 60
    const largeurPeriode = 27
    const largeurCompetenceMinimum = 5.2
    const largeurTableau = largeurPage - (marge * 2)
    const largeurCompetencesDisponible = largeurTableau - largeurRealisation - largeurPeriode
    const nombreCompetencesParPage = Math.max(
        1,
        Math.floor(largeurCompetencesDisponible / largeurCompetenceMinimum)
    )
    const largeurCompetence = Math.min(
        8,
        largeurCompetencesDisponible / Math.min(
            data.competences.length || 1,
            nombreCompetencesParPage
        )
    )
    const hauteurEnteteBloc = 10
    const hauteurEnteteCategorie = 9
    const hauteurEnteteCompetence = 46
    const debutEntete = 21
    const debutCorps =
        debutEntete + hauteurEnteteBloc + hauteurEnteteCategorie + hauteurEnteteCompetence
    const basCorps = hauteurPage - 14
    // Trie le référentiel par catégorie, puis conserve les compétences sans catégorie à la fin.
    const competencesTriees = []

    const ajouterCompetenceTries = (competence) => {
        let categorieCompetence = null
        let blocCompetence = null

        if (competence.categorie && competence.categorie.id !== undefined) {
            categorieCompetence = data.categories.find(
                (categorie) => String(categorie.id) === String(competence.categorie.id)
            )
        }

        if (!categorieCompetence && competence.id_categorie !== null) {
            categorieCompetence = data.categories.find(
                (categorie) => String(categorie.id) === String(competence.id_categorie)
            )
        }

        if (competence.bloc && competence.bloc.id !== undefined) {
            blocCompetence = data.categories.find(
                (categorie) => String(categorie.id) === String(competence.bloc.id)
            )
        }

        if (!blocCompetence && categorieCompetence) {
            if (categorieCompetence.categorie_parent) {
                blocCompetence = categorieCompetence.categorie_parent
            } else if (categorieCompetence.id_categorie_parent !== null) {
                blocCompetence = data.categories.find(
                    (categorie) =>
                        String(categorie.id) ===
                        String(categorieCompetence.id_categorie_parent)
                )
            }
        }

        competencesTriees.push({
            ...competence,
            exportCategorie: categorieCompetence,
            exportBloc: blocCompetence
        })
    }

    data.categories.forEach((categorie) => {
        data.competences.forEach((competence) => {
            let idCategorie = competence.id_categorie
            if (competence.categorie && competence.categorie.id !== undefined) {
                idCategorie = competence.categorie.id
            }

            if (String(idCategorie) === String(categorie.id)) {
                ajouterCompetenceTries(competence)
            }
        })
    })

    data.competences.forEach((competence) => {
        let idCategorie = competence.id_categorie
        if (competence.categorie && competence.categorie.id !== undefined) {
            idCategorie = competence.categorie.id
        }

        const categorieExiste = data.categories.some(
            (categorie) => String(categorie.id) === String(idCategorie)
        )

        if (!categorieExiste) {
            ajouterCompetenceTries(competence)
        }
    })

    // Prépare les réalisations et limite la description pour garder des lignes imprimables.
    const lignesPortfolio = []
    documentPdf.setFont('PortfolioSans', 'normal')
    documentPdf.setFontSize(6)

    data.realisations.forEach((realisation) => {
        let description = ''
        if (realisation.description) {
            description = String(realisation.description).replace(/\s+/g, ' ').trim()
        }

        let contexte = ''
        if (realisation.type) {
            contexte = String(realisation.type)
        }
        if (realisation.source) {
            if (contexte) {
                contexte += ' · '
            }
            contexte += String(realisation.source)
        }

        const nom = realisation.nom ? String(realisation.nom) : 'Réalisation sans nom'
        const nomLignes = documentPdf.splitTextToSize(nom, largeurRealisation - 4).slice(0, 2)
        const descriptionLignes = description
            ? documentPdf.splitTextToSize(description, largeurRealisation - 4).slice(0, 2)
            : []
        const contexteLignes = contexte
            ? documentPdf.splitTextToSize(contexte, largeurRealisation - 4).slice(0, 2)
            : []
        let hauteurLigne =
            4 +
            (nomLignes.length * 3.2) +
            (descriptionLignes.length * 2.8) +
            (contexteLignes.length * 2.6)

        if (hauteurLigne < 13) {
            hauteurLigne = 13
        }
        if (hauteurLigne > 25) {
            hauteurLigne = 25
        }

        let periode = formaterDate(realisation.date_debut)
        if (realisation.date_fin) {
            periode += '\nau ' + formaterDate(realisation.date_fin)
        } else {
            periode += '\nEn cours'
        }

        const competencesAssociees = []
        if (Array.isArray(realisation.competence_ids)) {
            realisation.competence_ids.forEach((id) => {
                competencesAssociees.push(String(id))
            })
        }

        lignesPortfolio.push({
            nomLignes: nomLignes,
            descriptionLignes: descriptionLignes,
            contexteLignes: contexteLignes,
            periode: periode,
            competencesAssociees: competencesAssociees,
            hauteur: hauteurLigne
        })
    })

    if (lignesPortfolio.length === 0) {
        lignesPortfolio.push({
            nomLignes: ['Aucune réalisation enregistrée'],
            descriptionLignes: [],
            contexteLignes: [],
            periode: '',
            competencesAssociees: [],
            hauteur: 13
        })
    }

    const tranchesCompetences = []
    if (competencesTriees.length === 0) {
        tranchesCompetences.push([])
    } else {
        for (
            let debut = 0;
            debut < competencesTriees.length;
            debut += nombreCompetencesParPage
        ) {
            tranchesCompetences.push(
                competencesTriees.slice(debut, debut + nombreCompetencesParPage)
            )
        }
    }

    const dessinerEntete = (competencesPage, numeroTranche) => {
        documentPdf.setFillColor(22, 42, 63)
        documentPdf.rect(0, 0, largeurPage, 16, 'F')
        documentPdf.setTextColor(255, 255, 255)
        documentPdf.setFont('PortfolioSans', 'bold')
        documentPdf.setFontSize(10)
        documentPdf.text('PORTFOLIO - ' + identiteCollaborateur, marge, 7)
        documentPdf.setFont('PortfolioSans', 'normal')
        documentPdf.setFontSize(7)
        documentPdf.text(
            'Généré le ' + new Date().toLocaleDateString('fr-FR'),
            largeurPage - marge,
            7,
            { align: 'right' }
        )
        documentPdf.text(
            'Compétences ' +
            (numeroTranche + 1) +
            ' / ' +
            tranchesCompetences.length,
            largeurPage - marge,
            12,
            { align: 'right' }
        )

        const xCompetences = marge + largeurRealisation + largeurPeriode
        const hauteurEntete =
            hauteurEnteteBloc + hauteurEnteteCategorie + hauteurEnteteCompetence

        // Les colonnes de réalisation et période occupent les deux rangées d'entête.
        documentPdf.setFillColor(235, 241, 246)
        documentPdf.setDrawColor(190, 202, 213)
        documentPdf.rect(
            marge,
            debutEntete,
            largeurRealisation,
            hauteurEntete,
            'FD'
        )
        documentPdf.rect(
            marge + largeurRealisation,
            debutEntete,
            largeurPeriode,
            hauteurEntete,
            'FD'
        )
        documentPdf.setTextColor(22, 42, 63)
        documentPdf.setFont('PortfolioSans', 'bold')
        documentPdf.setFontSize(8)
        documentPdf.text(
            documentPdf.splitTextToSize(
                'Réalisation / contexte',
                largeurRealisation - 6
            ),
            marge + 3,
            debutEntete + 9
        )
        documentPdf.text(
            documentPdf.splitTextToSize('Période', largeurPeriode - 4),
            marge + largeurRealisation + 2,
            debutEntete + 9
        )

        if (competencesPage.length === 0) {
            documentPdf.setFillColor(235, 241, 246)
            documentPdf.rect(
                xCompetences,
                debutEntete,
                largeurCompetencesDisponible,
                hauteurEntete,
                'FD'
            )
            documentPdf.setFont('PortfolioSans', 'normal')
            documentPdf.setFontSize(8)
            documentPdf.text(
                'Aucune compétence dans le référentiel',
                xCompetences + (largeurCompetencesDisponible / 2),
                debutEntete + (hauteurEntete / 2),
                { align: 'center' }
            )
            return
        }

        // Dessine les bandeaux parent et catégorie en fusionnant les colonnes adjacentes.
        const dessinerGroupesEntete = (propriete, y, hauteur, couleur) => {
            let indexCompetence = 0

            while (indexCompetence < competencesPage.length) {
                const groupeCourant = competencesPage[indexCompetence][propriete]
                let idGroupe = 'sans-' + propriete
                if (groupeCourant && groupeCourant.id !== undefined) {
                    idGroupe = String(groupeCourant.id)
                }

                let finGroupe = indexCompetence + 1
                while (finGroupe < competencesPage.length) {
                    const groupeSuivant = competencesPage[finGroupe][propriete]
                    let idGroupeSuivant = 'sans-' + propriete
                    if (groupeSuivant && groupeSuivant.id !== undefined) {
                        idGroupeSuivant = String(groupeSuivant.id)
                    }

                    if (idGroupeSuivant !== idGroupe) {
                        break
                    }
                    finGroupe += 1
                }

                let libelle = 'Sans catégorie'
                let code = ''
                if (groupeCourant) {
                    libelle = groupeCourant.nom
                    if (groupeCourant.code) {
                        code = String(groupeCourant.code)
                    }
                }

                const xGroupe = xCompetences + (indexCompetence * largeurCompetence)
                const largeurGroupe = (finGroupe - indexCompetence) * largeurCompetence

                documentPdf.setFillColor(couleur[0], couleur[1], couleur[2])
                documentPdf.setDrawColor(190, 202, 213)
                documentPdf.rect(xGroupe, y, largeurGroupe, hauteur, 'FD')

                documentPdf.setTextColor(22, 42, 63)
                documentPdf.setFont('PortfolioSans', 'bold')
                documentPdf.setFontSize(6)

                let texteGroupe = libelle
                if (code) {
                    texteGroupe = code + ' - ' + libelle
                }
                if (largeurGroupe < 16 && code) {
                    texteGroupe = code
                }

                const lignesGroupe = documentPdf
                    .splitTextToSize(texteGroupe, Math.max(largeurGroupe - 2, 3))
                    .slice(0, 2)
                const hauteurTexte = lignesGroupe.length * 2.5
                documentPdf.text(
                    lignesGroupe,
                    xGroupe + (largeurGroupe / 2),
                    y + ((hauteur - hauteurTexte) / 2) + 2,
                    { align: 'center' }
                )

                indexCompetence = finGroupe
            }
        }

        dessinerGroupesEntete(
            'exportBloc',
            debutEntete,
            hauteurEnteteBloc,
            [218, 231, 240]
        )
        dessinerGroupesEntete(
            'exportCategorie',
            debutEntete + hauteurEnteteBloc,
            hauteurEnteteCategorie,
            [235, 241, 246]
        )

        // Affiche chaque libellé de compétence verticalement dans sa propre colonne.
        competencesPage.forEach((competence, indexCompetence) => {
            const x = xCompetences + (indexCompetence * largeurCompetence)
            let libelle = competence.nom ? String(competence.nom) : 'Compétence'

            if (competence.code) {
                libelle = String(competence.code) + ' - ' + libelle
            }
            if (libelle.length > 52) {
                libelle = libelle.slice(0, 49) + '...'
            }

            const yEnteteCompetence =
                debutEntete + hauteurEnteteBloc + hauteurEnteteCategorie
            const centreEnteteCompetence =
                yEnteteCompetence + (hauteurEnteteCompetence / 2)
            let largeurLibelle = documentPdf.getTextWidth(libelle)

            // Raccourcit le texte uniquement s'il depasse la hauteur imprimable de la colonne.
            while (
                largeurLibelle > hauteurEnteteCompetence - 4 &&
                libelle.length > 4
            ) {
                libelle = libelle.slice(0, -4) + '...'
                largeurLibelle = documentPdf.getTextWidth(libelle)
            }

            documentPdf.setFillColor(248, 250, 252)
            documentPdf.setDrawColor(190, 202, 213)
            documentPdf.rect(
                x,
                yEnteteCompetence,
                largeurCompetence,
                hauteurEnteteCompetence,
                'FD'
            )
            documentPdf.setTextColor(22, 42, 63)
            // Helvetica utilise l'encodage WinAnsi de jsPDF, qui prend en charge les accents français.
            documentPdf.setFont('PortfolioSans', 'normal')
            documentPdf.setFontSize(5)
            documentPdf.text(
                libelle,
                x + (largeurCompetence / 2),
                centreEnteteCompetence + (largeurLibelle / 2),
                { angle: 90 }
            )
        })
    }

    // Chaque page contient la même matrice; seules les colonnes changent si le référentiel est large.
    let premierePage = true
    let nombrePages = 0

    tranchesCompetences.forEach((competencesPage, numeroTranche) => {
        let indexLigne = 0

        while (indexLigne < lignesPortfolio.length) {
            if (!premierePage) {
                documentPdf.addPage('a4', 'landscape')
            }
            premierePage = false
            nombrePages += 1

            dessinerEntete(competencesPage, numeroTranche)

            let y = debutCorps
            const largeurMatrice =
                largeurRealisation +
                largeurPeriode +
                (competencesPage.length * largeurCompetence)

            while (
                indexLigne < lignesPortfolio.length &&
                y + lignesPortfolio[indexLigne].hauteur <= basCorps
            ) {
                const ligne = lignesPortfolio[indexLigne]
                const hauteurLigne = ligne.hauteur
                const fond = indexLigne % 2 === 0 ? [255, 255, 255] : [246, 249, 251]

                documentPdf.setFillColor(fond[0], fond[1], fond[2])
                documentPdf.setDrawColor(205, 215, 223)
                documentPdf.rect(marge, y, largeurMatrice, hauteurLigne, 'FD')
                documentPdf.line(
                    marge + largeurRealisation,
                    y,
                    marge + largeurRealisation,
                    y + hauteurLigne
                )
                documentPdf.line(
                    marge + largeurRealisation + largeurPeriode,
                    y,
                    marge + largeurRealisation + largeurPeriode,
                    y + hauteurLigne
                )

                documentPdf.setTextColor(22, 42, 63)
                documentPdf.setFont('PortfolioSans', 'bold')
                documentPdf.setFontSize(6.8)
                documentPdf.text(ligne.nomLignes, marge + 2, y + 4)

                let hauteurTexte = ligne.nomLignes.length * 3.2
                if (ligne.descriptionLignes.length > 0) {
                    documentPdf.setFont('PortfolioSans', 'normal')
                    documentPdf.setFontSize(5.8)
                    documentPdf.setTextColor(72, 87, 100)
                    documentPdf.text(
                        ligne.descriptionLignes,
                        marge + 2,
                        y + 4 + hauteurTexte
                    )
                    hauteurTexte += ligne.descriptionLignes.length * 2.8
                }

                if (ligne.contexteLignes.length > 0) {
                    documentPdf.setFont('PortfolioSans', 'normal')
                    documentPdf.setFontSize(5.5)
                    documentPdf.setTextColor(88, 105, 118)
                    documentPdf.text(
                        ligne.contexteLignes,
                        marge + 2,
                        y + 4 + hauteurTexte
                    )
                }

                documentPdf.setFont('PortfolioSans', 'normal')
                documentPdf.setFontSize(6)
                documentPdf.setTextColor(45, 59, 71)
                const lignesPeriode = ligne.periode.split('\n')
                documentPdf.text(
                    lignesPeriode,
                    marge + largeurRealisation + (largeurPeriode / 2),
                    y + (hauteurLigne / 2) - ((lignesPeriode.length - 1) * 2),
                    { align: 'center' }
                )

                competencesPage.forEach((competence, indexCompetence) => {
                    const x =
                        marge +
                        largeurRealisation +
                        largeurPeriode +
                        (indexCompetence * largeurCompetence)
                    documentPdf.line(x, y, x, y + hauteurLigne)

                    if (
                        ligne.competencesAssociees.includes(String(competence.id))
                    ) {
                        documentPdf.setFillColor(218, 242, 234)
                        documentPdf.rect(
                            x,
                            y,
                            largeurCompetence,
                            hauteurLigne,
                            'F'
                        )
                        documentPdf.setTextColor(13, 105, 83)
                        documentPdf.setFont('PortfolioSans', 'bold')
                        documentPdf.setFontSize(7)
                        documentPdf.text(
                            'X',
                            x + (largeurCompetence / 2),
                            y + (hauteurLigne / 2) + 2,
                            { align: 'center' }
                        )
                        documentPdf.setDrawColor(205, 215, 223)
                        documentPdf.rect(x, y, largeurCompetence, hauteurLigne)
                    }
                })

                documentPdf.line(
                    marge + largeurRealisation + largeurPeriode +
                    (competencesPage.length * largeurCompetence),
                    y,
                    marge + largeurRealisation + largeurPeriode +
                    (competencesPage.length * largeurCompetence),
                    y + hauteurLigne
                )

                y += hauteurLigne
                indexLigne += 1
            }

            // Garantit l'avancement même si une ligne est plus haute que l'espace disponible.
            if (indexLigne < lignesPortfolio.length && y === debutCorps) {
                indexLigne += 1
            }
        }
    })

    // Numérote les pages après le rendu pour afficher le total définitif.
    for (let numeroPage = 1; numeroPage <= nombrePages; numeroPage += 1) {
        documentPdf.setPage(numeroPage)
        documentPdf.setDrawColor(205, 215, 223)
        documentPdf.line(marge, hauteurPage - 9, largeurPage - marge, hauteurPage - 9)
        documentPdf.setTextColor(88, 105, 118)
        documentPdf.setFont('PortfolioSans', 'normal')
        documentPdf.setFontSize(7)
        documentPdf.text(
            'Portfolio de compétences · Réalisations et référentiel',
            marge,
            hauteurPage - 4
        )
        documentPdf.text(
            'Page ' + numeroPage + ' / ' + nombrePages,
            largeurPage - marge,
            hauteurPage - 4,
            { align: 'right' }
        )
    }

    const dateFichier = new Date().toISOString().slice(0, 10)
    if (download) {
        documentPdf.save('portfolio-competences-' + dateFichier + '.pdf')
        return
    }

    return documentPdf.output('arraybuffer')
}
