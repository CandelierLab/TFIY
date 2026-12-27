import type { Issue } from './core/model.ts';

export type Language = 'en' | 'fr';

/** {0} is replaced by the detail of the issue. */
const en = {
  preview: 'Preview',
  previous: 'Previous slide',
  next: 'Next slide',
  notes: 'Speaker notes',
  overflow: 'The content does not fit in the slide',
  empty: 'No slide yet. Start one with: ## My first slide',
  slide: 'Slide',
  written: '{0} updated',
  foreign: '{0} already exists and was not made by TFIY. Replace it?',
  replace: 'Replace',
  failed: 'Could not write {0}',
  noFolder: 'Save the file first.',
  issues: {
    attribute: 'Unknown or incomplete attribute: {0}',
    width: 'Column width not understood: {0}. Write for example 1/2 or 40%.',
    widths: 'These columns are wider than the slide.',
    columns: '||| closes columns, but none is open. To open one, give its width: ||| 1/2',
    'math-open': 'This equation is not closed: $$ is missing. A blank line ends it.',
    math: 'Equation: {0}',
    setting: 'Setting not supported yet: {0}',
    format: 'The format is 16:9 or 4:3.',
    soon: 'Not supported yet: {0}',
    'file-missing': 'File not found in the media folder: {0}',
    'file-twice': 'Several files are named {0}. Write the folder too, to choose one.',
    'file-outside': '{0} is outside the folder of the presentation. Copy it into media.',
    'file-online': 'This file needs the internet during the talk.',
    overflow: 'The content does not fit in the slide.',
  } satisfies Record<Issue['code'], string>,
  soon: { video: 'video', animation: 'animation', table: 'table', citation: 'citation' } as Record<string, string>,
};

const fr: typeof en = {
  preview: 'Aperçu',
  previous: 'Diapo précédente',
  next: 'Diapo suivante',
  notes: "Notes d'orateur",
  overflow: 'Le contenu ne tient pas dans la diapo',
  empty: 'Pas encore de diapo. Pour en commencer une : ## Ma première diapo',
  slide: 'Diapo',
  written: '{0} mis à jour',
  foreign: "{0} existe déjà et n'a pas été créé par TFIY. Le remplacer ?",
  replace: 'Remplacer',
  failed: "Impossible d'écrire {0}",
  noFolder: "Enregistrez d'abord le fichier.",
  issues: {
    attribute: 'Attribut inconnu ou incomplet : {0}',
    width: 'Largeur de colonne non comprise : {0}. Écrire par exemple 1/2 ou 40%.',
    widths: 'Ces colonnes sont plus larges que la diapo.',
    columns: "||| ferme des colonnes, mais aucune n'est ouverte. Pour en ouvrir une, donner sa largeur : ||| 1/2",
    'math-open': "Cette équation n'est pas fermée : il manque $$. Une ligne vide y met fin.",
    math: 'Équation : {0}',
    setting: 'Réglage pas encore pris en charge : {0}',
    format: 'Le format est 16:9 ou 4:3.',
    soon: 'Pas encore pris en charge : {0}',
    'file-missing': 'Fichier introuvable dans le dossier media : {0}',
    'file-twice': "Plusieurs fichiers s'appellent {0}. Écrire aussi le dossier, pour en choisir un.",
    'file-outside': "{0} est en dehors du dossier de la présentation. Le copier dans media.",
    'file-online': "Ce fichier a besoin d'internet pendant l'exposé.",
    overflow: 'Le contenu ne tient pas dans la diapo.',
  },
  soon: { video: 'vidéo', animation: 'animation', table: 'tableau', citation: 'citation' },
};

export const words = (language: Language): typeof en => (language === 'fr' ? fr : en);

export const fill = (message: string, detail = ''): string => message.replace('{0}', () => detail);

export function explain(issue: Issue, language: Language): string {
  const { issues, soon } = words(language);
  const detail = issue.code === 'soon' ? soon[issue.detail ?? ''] : issue.detail;
  return fill(issues[issue.code], detail);
}
