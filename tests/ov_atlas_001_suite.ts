// tests/ov_atlas_001_suite.ts
import fs from 'node:fs';
import path from 'node:path';
import { SEED_VET_DISEASES } from '../src/vet/diseaseLibraryData';
import {
  getReferenceGapForDisease,
  getReferencePhotosForDisease,
  REFERENCE_ATLAS_COVERED_DISEASE_IDS,
  REFERENCE_ATLAS_GAPS,
  REFERENCE_ATLAS_PHOTOS
} from '../src/vet/referenceAtlasData';

const assert = (cond: boolean, msg: string) => {
  if (!cond) throw new Error(`ECHEC: ${msg}`);
};

function run() {
  const atlasDir = path.resolve(process.cwd(), 'public', 'atlas');
  assert(SEED_VET_DISEASES.length === 30, `Attendu 30 maladies initiales, trouvé ${SEED_VET_DISEASES.length}`);

  let covered = 0;
  let gaps = 0;
  let totalBytes = 0;

  for (const d of SEED_VET_DISEASES) {
    const refs = getReferencePhotosForDisease(d.id);
    const gap = getReferenceGapForDisease(d.id);
    // Vérifier que les statuts médicaux initiaux restent intacts ('brouillon')
    assert(d.statut_validation === 'brouillon', `Statut médical modifié sur ${d.id}`);

    if (refs.length > 0) {
      covered++;
      assert(!gap, `${d.id} ne doit pas être à la fois couvert et en lacune`);
      for (const p of refs) {
        assert(Boolean(p.captionFr.trim() && p.captionAr.trim()), `Légende FR/AR manquante pour ${p.id}`);
        assert(Boolean(p.zoneFr.trim() && p.zoneAr.trim()), `Zone FR/AR manquante pour ${p.id}`);
        assert(Boolean(p.author.trim() && p.institution.trim()), `Auteur/Institution manquant pour ${p.id}`);
        assert(p.sourceUrl.startsWith('https://'), `URL source invalide pour ${p.id}`);
        assert(Boolean(p.license.trim() && p.consultedDate.trim()), `Licence/Date manquante pour ${p.id}`);
        const fp = path.join(atlasDir, p.file);
        assert(fs.existsSync(fp), `Fichier image manquant : ${fp}`);
        const buf = fs.readFileSync(fp);
        totalBytes += buf.length;
        assert(buf.length > 10_000, `Fichier image trop petit : ${p.file} (${buf.length} o)`);
        assert(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff, `En-tête JPEG invalide : ${p.file}`);
      }
    } else {
      gaps++;
      assert(Boolean(gap && gap.reasonFr.trim() && gap.reasonAr.trim()), `Lacune FR/AR non documentée pour ${d.id}`);
    }
  }

  assert(covered === 17, `Couverture attendue 17/30, obtenue ${covered}/30`);
  assert(gaps === 13, `Lacunes attendues 13/30, obtenues ${gaps}/30`);
  assert(covered + gaps === 30, 'Somme couvertes + lacunes != 30');
  assert(REFERENCE_ATLAS_COVERED_DISEASE_IDS.length === 17, 'REFERENCE_ATLAS_COVERED_DISEASE_IDS != 17');
  assert(Object.keys(REFERENCE_ATLAS_GAPS).length === 13, 'REFERENCE_ATLAS_GAPS != 13');
  assert(REFERENCE_ATLAS_PHOTOS.length === 23, `Attendu 23 photos, trouvé ${REFERENCE_ATLAS_PHOTOS.length}`);

  console.log(
    `PASS OV-ATLAS-001: 30/30 fiches contrôlées (${covered} illustrées / ${REFERENCE_ATLAS_PHOTOS.length} photos JPEG valides, ${Math.round(totalBytes / 1024)} KB total, ${gaps} lacunes FR/AR documentées, statuts médicaux intacts).`
  );
}

run();
