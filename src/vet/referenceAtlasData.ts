// src/vet/referenceAtlasData.ts
// Catalogue hors ligne de photographies ovines de référence (OV-ATLAS-001).
// Indexé par identifiant stable de maladie (DIS-*).
// Distinct des photos privées de l'élevage (disease.atlas) et de la validation vétérinaire médicale.

export interface ReferenceAtlasPhoto {
  id: string;
  diseaseId: string;
  file: string;
  captionFr: string;
  captionAr: string;
  zoneFr: string;
  zoneAr: string;
  author: string;
  institution: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  consultedDate: string; // YYYY-MM-DD
}

export interface ReferenceAtlasGap {
  diseaseId: string;
  reasonFr: string;
  reasonAr: string;
}

export const getReferenceAtlasImageUrl = (file: string): string => {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}atlas/${file}`;
};

export const REFERENCE_ATLAS_PHOTOS: ReferenceAtlasPhoto[] = [
  {
    id: 'REF-DIS-ENTEROTOXEMIE-1',
    diseaseId: 'DIS-ENTEROTOXEMIE',
    file: 'dis-enterotoxemie-1.jpg',
    captionFr: "Adénite des ganglions mésentériques lors d'entérotoxémie ovine (autopsie).",
    captionAr: 'التهاب العقد اللمفاوية المعوية في حالة تسمم معوي لدى الأغنام (تشريح).',
    zoneFr: 'Abdomen / intestins',
    zoneAr: 'البطن والأمعاء',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Tocsiboylite_glandes_boyelreces_efouw%C3%AAyes.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-LYMPHADENITE-1',
    diseaseId: 'DIS-LYMPHADENITE',
    file: 'dis-lymphadenite-1.jpg',
    captionFr: 'Lymphadénite caséeuse chez une brebis : abcès caséeux lamellé et lésion ouverte.',
    captionAr: 'التهاب العقد اللمفاوية التجبني لدى نعجة: خراج متجبن وموضع مفتوح.',
    zoneFr: 'Cou / ganglions',
    zoneAr: 'الرقبة والعقد اللمفاوية',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Crexho%C3%BBles_froumaedjreces_berbis3.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-CLAVELEE-1',
    diseaseId: 'DIS-CLAVELEE',
    file: 'dis-clavelee-1.jpg',
    captionFr: "Clavelée ovine : papules et croûtes typiques dans la région axillaire d'une brebis.",
    captionAr: 'جدري الأغنام: بثور وقشور مميزة تحت إبط نعجة.',
    zoneFr: 'Peau / aisselle',
    zoneAr: 'الجلد وتحت الإبط',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Noer%C3%A8s_plokes_berbis_axhele1.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-CLAVELEE-2',
    diseaseId: 'DIS-CLAVELEE',
    file: 'dis-clavelee-2.jpg',
    captionFr: 'Lésions de clavelée ovine sur la face, autour des yeux et sur les oreilles.',
    captionAr: 'آفات جدري الأغنام على الوجه وحول العينين وعلى الأذنين.',
    zoneFr: 'Tête / yeux / oreilles',
    zoneAr: 'الرأس والعينان والأذنان',
    author: 'Dr Lucien Mahin (L. Mahin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Volant%C3%A8s_pokes_apr%C3%A8s_eploctaedje_tiesse_fritches.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-ECTHYMA-1',
    diseaseId: 'DIS-ECTHYMA',
    file: 'dis-ecthyma-1.jpg',
    captionFr: "Ecthyma contagieux (Orf) : croûtes épaisses sur les lèvres et le chanfrein d'un ovin.",
    captionAr: 'الإكثيما المعدية (بوفم): قشور سميكة حول الشفتين والأنف لدى رأس غنم.',
    zoneFr: 'Lèvres / nez',
    zoneAr: 'الشفتان والأنف',
    author: 'Dnatheist',
    institution: 'Wikimedia Commons (cas clinique ovin documenté)',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Sheep_with_orf.jpg',
    license: 'CC BY 2.5',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.5',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-ECTHYMA-2',
    diseaseId: 'DIS-ECTHYMA',
    file: 'dis-ecthyma-2.jpg',
    captionFr: 'Ecthyma contagieux labial chez un ovin (lésions croûteuses aux commissures).',
    captionAr: 'الإكثيما المعدية على الشفتين لدى الأغنام (قشور على زوايا الفم).',
    zoneFr: 'Bouche / lèvres',
    zoneAr: 'الفم والشفتان',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Ploketes_volantes_lepes.JPG',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-STRONGYLOSE-1',
    diseaseId: 'DIS-STRONGYLOSE',
    file: 'dis-strongylose-1.jpg',
    captionFr: 'Œdème sous-mandibulaire (« signe de la bouteille ») chez une brebis fortement parasitée.',
    captionAr: 'وذمة تحت الفك (علامة القارورة) لدى نعجة مصابة بطفيليات داخلية.',
    zoneFr: 'Auge / sous-mandibulaire',
    zoneAr: 'تحت الفك السفلي',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Berbis_botaye-fritche.jpeg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-STRONGYLOSE-2',
    diseaseId: 'DIS-STRONGYLOSE',
    file: 'dis-strongylose-2.jpg',
    captionFr: 'Haemonchus contortus adulte (strongle hématophage de la caillette du mouton) et œufs.',
    captionAr: 'دودة الهيمونكس (طفيلي معدة الأغنام الماص للدم) مع بيوضها.',
    zoneFr: 'Caillette / parasite',
    zoneAr: 'المعدة والطفيل',
    author: 'Oregon State University',
    institution: 'Oregon State University / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Haemonchus_contortus_adult_and_eggs.jpg',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-FASCIOLOSE-1',
    diseaseId: 'DIS-FASCIOLOSE',
    file: 'dis-fasciolose-1.jpg',
    captionFr: 'Foie ovin : canaux biliaires épaissis et vésicule enflammée infestés par Fasciola hepatica.',
    captionAr: 'كبد خروف: التهاب القنوات الصفراوية والمرارة نتيجة الإصابة بالدودة الكبدية.',
    zoneFr: 'Foie / voies biliaires',
    zoneAr: 'الكبد والقنوات الصفراوية',
    author: 'Alan R. Walker',
    institution: 'University of Edinburgh / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Fasciola-hepatica-bileduct.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-GALE-1',
    diseaseId: 'DIS-GALE',
    file: 'dis-gale-1.jpg',
    captionFr: 'Gale psoroptique sévère chez un ovin : perte étendue de laine et croûtes cutanées.',
    captionAr: 'جرب شديد لدى الأغنام (Psoroptes): تساقط واسع للصوف وقشور جلدية.',
    zoneFr: 'Peau / toison',
    zoneAr: 'الجلد والصوف',
    author: 'Alan R. Walker',
    institution: 'University of Edinburgh / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Psoroptic-sheep-scab.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-GALE-2',
    diseaseId: 'DIS-GALE',
    file: 'dis-gale-2.jpg',
    captionFr: 'Gale psoroptique ovine : peau enflammée et acariens Psoroptes visibles en gros plan.',
    captionAr: 'جرب الأغنام عن قرب: التهاب الجلد وظهور سوس الجرب.',
    zoneFr: 'Peau / lésion',
    zoneAr: 'الجلد والآفة',
    author: 'Alan R. Walker',
    institution: 'University of Edinburgh / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Psoroptes-sheepscab.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-OESTROSE-1',
    diseaseId: 'DIS-OESTROSE',
    file: 'dis-oestrose-1.jpg',
    captionFr: "Larves d'Oestrus ovis (œstre du mouton) responsables de l'œstrose nasale ovine.",
    captionAr: 'يرقات نغف أنف الأغنام (Oestrus ovis) المسببة لالتهاب الجيوب الأنفية.',
    zoneFr: 'Cavités nasales / sinus',
    zoneAr: 'التجويف الأنفي والجيوب',
    author: 'Alan R. Walker',
    institution: 'University of Edinburgh / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Oestrus-ovis-larva.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-PASTEURELLOSE-1',
    diseaseId: 'DIS-PASTEURELLOSE',
    file: 'dis-pasteurellose-1.jpg',
    captionFr: "Écoulement spumeux buccal lors d'une pneumonie suraiguë ovine à Mannheimia haemolytica.",
    captionAr: 'إفرازات رغوية من الفم في حالة التهاب رئوي حاد بالأغنام بسبب الباستوريلا (Mannheimia haemolytica).',
    zoneFr: 'Bouche / respiratoire',
    zoneAr: 'الفم والجهاز التنفسي',
    author: 'Aslaoui Ikrame',
    institution: 'Cas vétérinaire ovin documenté / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Spume_ovin_pneumonie.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-PASTEURELLOSE-2',
    diseaseId: 'DIS-PASTEURELLOSE',
    file: 'dis-pasteurellose-2.jpg',
    captionFr: 'Pneumonie suraiguë sévère des deux poumons chez un ovin infecté par Mannheimia haemolytica.',
    captionAr: 'التهاب رئوي حاد وشديد في الرئتين لدى رأس غنم مصاب بـ Mannheimia haemolytica.',
    zoneFr: 'Poumons (autopsie)',
    zoneAr: 'الرئتان (تشريح)',
    author: 'Aslaoui Ikrame',
    institution: 'Cas vétérinaire ovin documenté / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Pneumonie_ovin_deux_poumons.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-PNEUMONIE-ATYP-1',
    diseaseId: 'DIS-PNEUMONIE-ATYP',
    file: 'dis-pneumonie-atyp-1.jpg',
    captionFr: 'Pneumonie enzootique ovine : hépatisation ventrale des lobes apical, cardiaque et diaphragmatique.',
    captionAr: 'التهاب رئوي مزمن متوطن في الأغنام: تصلب الفصوص الأمامية والسفلية للرئة.',
    zoneFr: 'Poumons (autopsie)',
    zoneAr: 'الرئتان (تشريح)',
    author: 'Dr Lucien Mahin (L. Mahin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Peumons_foetijh%C3%AEs.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-CARENCE-SELENIUM-1',
    diseaseId: 'DIS-CARENCE-SELENIUM',
    file: 'dis-carence-selenium-1.jpg',
    captionFr: 'Agneau atteint de dystrophie musculaire nutritionnelle (maladie du muscle blanc, carence Se/Vit E).',
    captionAr: 'حمل مصاب بمرض العضلات البيضاء (نقص السيلينيوم وفيتامين E).',
    zoneFr: 'Membres / posture',
    zoneAr: 'الأطراف والوقفة',
    author: 'Dr Lucien Mahin',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Agnea_blank%C3%A8s_tch%C3%A5s.jpeg',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-HYPOCALCEMIE-1',
    diseaseId: 'DIS-HYPOCALCEMIE',
    file: 'dis-hypocalcemie-1.jpg',
    captionFr: 'Hypocalcémie post-partum chez une brebis : décubitus avant perfusion calcique (T0).',
    captionAr: 'نقص الكالسيوم (حمى الحليب) بعد الولادة لدى نعجة: رقود قبل العلاج.',
    zoneFr: 'État général / décubitus',
    zoneAr: 'الحالة العامة والرقود',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Touma_berbis_bedl%C3%AAye_T0_co%C3%BBtcheye.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-MAMMITE-AIGUE-1',
    diseaseId: 'DIS-MAMMITE-AIGUE',
    file: 'dis-mammite-aigue-1.jpg',
    captionFr: 'Mammite gangreneuse chez une brebis : délimitation nette du tissu nécrosé (flèches).',
    captionAr: 'التهاب الضرع الغرغريني لدى نعجة: حدود واضحة للأنسجة المصابة بالغرغرينا (الأسهم).',
    zoneFr: 'Mamelle',
    zoneAr: 'الضرع',
    author: 'Dr Lucien Mahin (L. Mahin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Mamite_al_grangrinne_berbis_fritches.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-PIETIN-1',
    diseaseId: 'DIS-PIETIN',
    file: 'dis-pietin-1.jpg',
    captionFr: 'Piétin ovin : brebis pâturant à genoux en raison de la douleur podale.',
    captionAr: 'تعفن الأظلاف: نعجة ترعى على ركبتيها بسبب ألم الحوافر.',
    zoneFr: 'Pieds / posture',
    zoneAr: 'الأظلاف والوقفة',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:P%C3%AEtin_berbis_magnaedje_a_djnos.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-PIETIN-2',
    diseaseId: 'DIS-PIETIN',
    file: 'dis-pietin-2.jpg',
    captionFr: "Piétin ovin : nécrose et décollement de la corne après parage de l'onglon (flèches).",
    captionAr: 'تعفن الأظلاف: تعفن وانفصال قرن الظلف بعد التقليم (الأسهم).',
    zoneFr: 'Onglons',
    zoneAr: 'الأظلاف',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:P%C3%AEtin_berbis_droete_onglete_ritaeyeye_pourixhmint_(fritches).jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-DIARRHEE-NEONATALE-1',
    diseaseId: 'DIS-DIARRHEE-NEONATALE',
    file: 'dis-diarrhee-neonatale-1.jpg',
    captionFr: "Diarrhée néonatale / dysenterie d'agneau : souillure fécale adhérente à la région caudale.",
    captionAr: 'إسهال الحملان حديثي الولادة: آثار إسهال ملتصقة بمنطقة الذيل.',
    zoneFr: 'Région caudale / digestif',
    zoneAr: 'منطقة الذيل والجهاز الهضمي',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Schite_%C3%A5_sonk_des_agneas_mannixhaedje_caw%C3%AE.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-TEIGNE-1',
    diseaseId: 'DIS-TEIGNE',
    file: 'dis-teigne-1.jpg',
    captionFr: "Teigne ovine (Trichophyton verrucosum) : plaques croûteuses dépilées sur la tête d'un mouton.",
    captionAr: 'القوباء الحلقية (الفطريات الجلدية): بقع دائرية خالية من الصوف وقشور على رأس خروف.',
    zoneFr: 'Tête / peau',
    zoneAr: 'الرأس والجلد',
    author: 'Dr Lucien Mahin (Lucyin)',
    institution: 'Collection vétérinaire Dr Lucien Mahin (réf. Pandey, Mahin & Vanbreuseghem 1979) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Diele_tiesse_bedot.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  },
  {
    id: 'REF-DIS-INTOX-PLANTES-1',
    diseaseId: 'DIS-INTOX-PLANTES',
    file: 'dis-intox-plantes-1.jpg',
    captionFr: 'Intoxication végétale (photosensibilisation à Hypericum tomentosum) : lésions faciales et périoculaires sévères chez un agneau.',
    captionAr: 'تسمم نباتي (حساسية ضوئية لنبات العرن): آفات شديدة بالوجه وحول العينين لدى حمل.',
    zoneFr: 'Tête / yeux / oreilles',
    zoneAr: 'الرأس والعينان والأذنان',
    author: 'Dr Lucien Mahin',
    institution: 'Collection vétérinaire Dr Lucien Mahin (DVM, Maroc) / Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Fototinr%C3%BBlijhaedje_gr%C3%A5ve_tiesse_ouy2.JPG',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    consultedDate: '2026-12-21'
  }
];

const DEFAULT_GAP_FR =
  'Aucune photographie clinique ovine vérifiée et librement redistribuable hors ligne n’est encore disponible pour cette fiche. Vous pouvez ajouter vos propres photos privées de l’élevage ci-dessous.';
const DEFAULT_GAP_AR =
  'لا تتوفر حالياً صورة سريرية موثقة ومجانية لإعادة التوزيع دون اتصال لهذه البطاقة. يمكنك إضافة صورك الخاصة بالمزرعة أدناه.';

export const REFERENCE_ATLAS_GAPS: Record<string, ReferenceAtlasGap> = {
  'DIS-ACIDOSE': { diseaseId: 'DIS-ACIDOSE', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-METEORISATION': { diseaseId: 'DIS-METEORISATION', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-CARENCE-CUIVRE': { diseaseId: 'DIS-CARENCE-CUIVRE', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-TOXEMIE-GESTATION': { diseaseId: 'DIS-TOXEMIE-GESTATION', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-BRUCELLOSE': { diseaseId: 'DIS-BRUCELLOSE', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-CHLAMYDIOSE': { diseaseId: 'DIS-CHLAMYDIOSE', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-AGALACTIE': { diseaseId: 'DIS-AGALACTIE', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-ARTHRITE-AGNEAU': { diseaseId: 'DIS-ARTHRITE-AGNEAU', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-OMPHALOPHLEBITE': { diseaseId: 'DIS-OMPHALOPHLEBITE', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-DERMATOPHILOSE': { diseaseId: 'DIS-DERMATOPHILOSE', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-FRACTURE-TRAUMA': { diseaseId: 'DIS-FRACTURE-TRAUMA', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-MYIASE': { diseaseId: 'DIS-MYIASE', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR },
  'DIS-INTOX-CUIVRE': { diseaseId: 'DIS-INTOX-CUIVRE', reasonFr: DEFAULT_GAP_FR, reasonAr: DEFAULT_GAP_AR }
};

export const getReferencePhotosForDisease = (diseaseId: string): ReferenceAtlasPhoto[] =>
  REFERENCE_ATLAS_PHOTOS.filter(p => p.diseaseId === diseaseId);

export const getReferenceGapForDisease = (diseaseId: string): ReferenceAtlasGap | undefined =>
  REFERENCE_ATLAS_GAPS[diseaseId];

export const REFERENCE_ATLAS_COVERED_DISEASE_IDS = Array.from(
  new Set(REFERENCE_ATLAS_PHOTOS.map(p => p.diseaseId))
);
