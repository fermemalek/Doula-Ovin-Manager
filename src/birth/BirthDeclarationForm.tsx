// src/birth/BirthDeclarationForm.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { db, type Animal } from '../db';
import { genererChronoAutomatique } from '../utils/chrono';
import { useLanguage } from '../context/LanguageContext';
import { findAnimalByEarTag, getAnimalDisplayTag, normalizeEarTag } from '../utils/earTag';

const UNKNOWN_MOTHER_VALUE = '__INCONNUE__';

const MIN_BREEDING_AGE_DAYS = 180; // 6 mois minimum pour être parent

const isEligibleParent = (a: Animal): boolean => {
  if (a.statut === 'decede') return false;
  const refDateStr = a.date_naissance || (a.origine === 'naissance' ? a.date_arrivee : undefined);
  if (!refDateStr) return true; // Adulte acheté sans date de naissance renseignée
  const birth = new Date(refDateStr);
  if (isNaN(birth.getTime())) return true;
  const ageDays = (Date.now() - birth.getTime()) / (1000 * 60 * 60 * 24);
  return ageDays >= MIN_BREEDING_AGE_DAYS;
};

interface BirthDeclarationFormProps {
  initialMotherId?: string | null;
  onConsumeInitialMother?: () => void;
}

export const BirthDeclarationForm = ({
  initialMotherId,
  onConsumeInitialMother
}: BirthDeclarationFormProps = {}) => {
  const { language, isRtl } = useLanguage();
  const isAr = language === 'ar';

  const [idMere, setIdMere] = useState(initialMotherId || '');
  const [closeMotherGestation, setCloseMotherGestation] = useState(true);
  const [idPere, setIdPere] = useState('');
  const [poidsNaissance, setPoidsNaissance] = useState<string>('');
  const [sexe, setSexe] = useState<'male' | 'femelle' | ''>('');
  const [brixValue, setBrixValue] = useState<string>('');
  const [checklist, setChecklist] = useState([false, false, false, false]);
  const [animauxList, setAnimauxList] = useState<Animal[]>([]);
  const [anneeAgneau, setAnneeAgneau] = useState(new Date().getFullYear().toString().slice(-2));
  const [wilayaAgneau, setWilayaAgneau] = useState('00');
  const [chronoAgneau, setChronoAgneau] = useState('00001');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const meresList = useMemo(
    () => animauxList.filter(a => a.sexe === 'femelle' && isEligibleParent(a)),
    [animauxList]
  );
  const selectedMother = useMemo(
    () => meresList.find(a => a.id === idMere) || null,
    [meresList, idMere]
  );
  const peresList = useMemo(
    () => animauxList.filter(a => a.sexe === 'male' && isEligibleParent(a)),
    [animauxList]
  );

  const colostrumData = useMemo(() => {
    const poids = parseFloat(poidsNaissance);
    const brix = parseFloat(brixValue);

    if (isNaN(poids) || poids <= 0 || isNaN(brix) || brix < 0) return null;

    let status = 'Excellent';
    let isAlert = false;
    let alertMsg = '';

    if (brix < 22) {
      status = 'Mauvais';
      isAlert = true;
      alertMsg = 'Colostrum de faible qualité. Pensez à utiliser une banque de colostrum ou un substitut.';
    } else if (brix >= 22 && brix <= 25) {
      status = 'Moyen (Surveillance)';
      isAlert = false;
    } else if (brix > 25 && brix <= 30) {
      status = 'Bon';
    }

    const quantiteMl = Math.round(poids * 100);
    const repas = Math.round(quantiteMl / 3.5);

    return { status, isAlert, alertMsg, quantiteMl, repas, brix };
  }, [poidsNaissance, brixValue]);

  useEffect(() => {
    const loadInitial = async () => {
      const [animaux, nextChrono] = await Promise.all([
        db.animals.toArray(),
        genererChronoAutomatique(anneeAgneau, '00')
      ]);
      setAnimauxList(animaux);
      setChronoAgneau(nextChrono);
    };
    loadInitial();
  }, [anneeAgneau]);

  useEffect(() => {
    if (initialMotherId) {
      setIdMere(initialMotherId);
      setCloseMotherGestation(true);
      onConsumeInitialMother?.();
    }
  }, [initialMotherId, onConsumeInitialMother]);

  const handleWilayaAgneauChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setWilayaAgneau(val);
    if (val.length === 2) {
      const nouveauChrono = await genererChronoAutomatique(anneeAgneau, val);
      setChronoAgneau(nouveauChrono);
    } else {
      setChronoAgneau('00000');
    }
  };

  const handleCheck = (index: number) => {
    const newChecklist = [...checklist];
    newChecklist[index] = !newChecklist[index];
    setChecklist(newChecklist);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!idMere) {
      setErrorMsg(
        isAr
          ? 'يرجى اختيار الأم أو تحديد "أم غير معروفة".'
          : 'Veuillez sélectionner la mère ou choisir « Mère inconnue ».'
      );
      return;
    }

    const poidsNum = parseFloat(poidsNaissance);
    if (isNaN(poidsNum) || poidsNum <= 0) {
      setErrorMsg(
        isAr
          ? 'يجب أن يكون وزن الولادة أكبر من 0 كغ.'
          : 'Le poids de naissance doit être strictement supérieur à 0 kg.'
      );
      return;
    }

    if (!colostrumData) {
      setErrorMsg(
        isAr
          ? 'يرجى إدخال قيمة Brix صالحة (0 أو أكثر).'
          : 'Veuillez saisir un score Brix valide (0 ou plus).'
      );
      return;
    }

    if (!sexe) {
      setErrorMsg(isAr ? 'يرجى تحديد جنس الحمل.' : "Veuillez sélectionner le sexe de l'agneau.");
      return;
    }

    const cleanChrono = chronoAgneau.trim();
    if (!cleanChrono) {
      setErrorMsg(isAr ? 'يرجى إدخال الرقم التسلسلي.' : 'Veuillez saisir le numéro séquentiel.');
      return;
    }

    const idAgneau = normalizeEarTag(`${anneeAgneau.trim()}-${wilayaAgneau.trim()}-${cleanChrono}`);
    const existant = await findAnimalByEarTag(idAgneau);
    if (existant) {
      setErrorMsg(
        isAr
          ? `الرقم التسلسلي ${idAgneau} موجود بالفعل في القطيع.`
          : `Le numéro de boucle ${idAgneau} existe déjà dans le troupeau.`
      );
      return;
    }
    const isUnknownMother = idMere === UNKNOWN_MOTHER_VALUE;
    const nowIso = new Date().toISOString();

    try {
      await db.animals.add({
        id: idAgneau,
        origine: 'naissance',
        date_naissance: nowIso,
        id_mere: isUnknownMother ? 'Inconnue' : idMere,
        id_pere: idPere || undefined,
        race: 'Né sur place',
        sexe: sexe as 'male' | 'femelle',
        poids_initial: poidsNum,
        date_arrivee: nowIso,
        brix_mere: colostrumData.brix,
        statut: 'stock',
        etat_sante: 'sain',
        date_creation: nowIso
      });

      await db.pesees.add({
        animal_id: idAgneau,
        date_pesee: nowIso,
        poids: poidsNum,
        type_pesee: 'P0'
      });

      if (!isUnknownMother) {
        const mere = await db.animals.get(idMere);
        if (mere) {
          const motherPatch: Partial<Animal> = { brix_mere: colostrumData.brix };
          if (mere.est_gestante && closeMotherGestation) {
            motherPatch.est_gestante = false;
            motherPatch.mois_gestation = undefined;
            motherPatch.date_constat_gestation = undefined;
            motherPatch.date_agnelage_prevue = undefined;
          }
          await db.animals.update(idMere, motherPatch);
        }
      }

      alert(`Agneau ${idAgneau} et sa pesée P0 sauvegardés dans la base !`);

      const nextYear = new Date().getFullYear().toString().slice(-2);
      const nextChrono = await genererChronoAutomatique(nextYear, '00');
      setIdMere('');
      setIdPere('');
      setPoidsNaissance('');
      setBrixValue('');
      setAnneeAgneau(nextYear);
      setWilayaAgneau('00');
      setChronoAgneau(nextChrono);
      setChecklist([false, false, false, false]);
      setSexe('');
    } catch (error) {
      console.error('Erreur de sauvegarde :', error);
      setErrorMsg('Erreur lors de la sauvegarde (vérifiez que ce matricule n\'existe pas déjà).');
    }
  };

  const gestes = [
    'Dégagement des voies respiratoires (nez et bouche).',
    'Désinfection du cordon ombilical (Iode à 7%).',
    'Vérification de la tétine de la mère (retirer le bouchon de cire).',
    'Aide à la première tétée (dans les 2 premières heures).'
  ];

  return (
    <div className="bg-gray-50 min-h-screen pb-8 overflow-x-hidden">
      <header
        className={`bg-[#2C5E43] text-white p-4 sticky top-0 z-10 shadow-md ${
          isRtl ? 'pr-14' : 'pl-14'
        }`}
      >
        <h1 className="text-lg font-bold">
          {isAr ? 'بروتوكول الولادة' : 'Protocole Agnelage'}
        </h1>
        <p className="text-xs text-green-200">
          {isAr ? 'تصريح بولادة جديدة' : 'Déclaration de naissance'}
        </p>
      </header>

      <form onSubmit={handleSubmit} className="p-4 space-y-5 max-w-2xl mx-auto">
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold p-3 rounded-xl">
            {errorMsg}
          </div>
        )}

        {/* SECTION PARENTÉ */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            Parenté & Identification Agneau
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className="block text-sm font-medium text-gray-700 mb-1">Mère *</label>
              <select
                required
                value={idMere}
                onChange={e => setIdMere(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              >
                <option value="">Sélectionner la mère</option>
                <option value={UNKNOWN_MOTHER_VALUE}>Mère inconnue</option>
                {meresList.map(a => (
                  <option key={a.id} value={a.id}>
                    {getAnimalDisplayTag(a)} ({a.race || 'Race N/C'}){a.est_gestante ? ' • Gestante' : ''}
                  </option>
                ))}
              </select>
              {selectedMother?.est_gestante && (
                <label className="mt-2 flex items-center gap-2 bg-pink-50 border border-pink-200 rounded-lg p-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={closeMotherGestation}
                    onChange={e => setCloseMotherGestation(e.target.checked)}
                    className="w-4 h-4 text-[#2C5E43] rounded"
                  />
                  <span className="text-xs font-semibold text-pink-900">
                    Clôturer le suivi de gestation de cette mère (agnelage effectué)
                  </span>
                </label>
              )}
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-medium text-gray-700 mb-1">Père</label>
              <select
                value={idPere}
                onChange={e => setIdPere(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              >
                <option value="">Sélectionner le père (optionnel)</option>
                {peresList.map(a => (
                  <option key={a.id} value={a.id}>
                    {getAnimalDisplayTag(a)} ({a.race || 'Race N/C'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Matricule de l'Agneau
            </label>
            <div className="flex items-center gap-1.5 min-w-0">
              <input
                type="text"
                maxLength={2}
                value={anneeAgneau}
                onChange={e => setAnneeAgneau(e.target.value)}
                className="w-14 flex-shrink-0 text-center border border-gray-300 rounded-lg p-2.5 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
              <span className="text-gray-500 font-bold">-</span>
              <input
                type="text"
                maxLength={2}
                value={wilayaAgneau}
                onChange={handleWilayaAgneauChange}
                className="w-14 flex-shrink-0 text-center border border-gray-300 rounded-lg p-2.5 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                placeholder="00"
              />
              <span className="text-gray-500 font-bold">-</span>
              <input
                type="text"
                required
                value={chronoAgneau}
                onChange={e => setChronoAgneau(e.target.value)}
                placeholder="00001"
                className="flex-1 min-w-0 text-center border border-gray-300 bg-white rounded-lg p-2.5 font-bold text-gray-800 outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
            <p className="text-[10px] text-gray-400 mt-1">
              Laisser 00 pour la Wilaya si l'agneau est né sur l'exploitation • Numéro séquentiel modifiable
            </p>
          </div>
        </div>

        {/* SECTION NÉONATALE */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            Données Néonatales
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Poids Naissance (kg) *
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                required
                value={poidsNaissance}
                onChange={e => setPoidsNaissance(e.target.value)}
                className="w-full border-2 border-[#2C5E43] rounded-lg p-3 font-bold text-lg text-center outline-none"
                placeholder="0.0"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Test Brix (Chiffre) *
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                required
                value={brixValue}
                onChange={e => setBrixValue(e.target.value)}
                className="w-full border-2 border-gray-300 rounded-lg p-3 font-bold text-lg text-center outline-none focus:ring-2 focus:ring-[#2C5E43]"
                placeholder="0.0"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Sexe de l'agneau *
            </label>
            <div className="flex gap-6 mt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="sexeNaissance"
                  value="male"
                  checked={sexe === 'male'}
                  onChange={() => setSexe('male')}
                  className="w-4 h-4 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300"
                  required
                />
                <span className="text-sm font-medium text-gray-700">Mâle</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="sexeNaissance"
                  value="femelle"
                  checked={sexe === 'femelle'}
                  onChange={() => setSexe('femelle')}
                  className="w-4 h-4 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300"
                  required
                />
                <span className="text-sm font-medium text-gray-700">Femelle</span>
              </label>
            </div>
          </div>

          {colostrumData?.isAlert && (
            <div className="bg-red-100 border-l-4 border-red-500 text-red-800 p-4 rounded-r-lg animate-pulse">
              <p className="font-extrabold text-sm">⚠️ ALERTE COLOSTRUM</p>
              <p className="text-xs mt-1">{colostrumData.alertMsg}</p>
            </div>
          )}

          {colostrumData && !colostrumData.isAlert && (
            <div className="bg-green-50 border border-green-200 text-green-800 p-4 rounded-lg">
              <p className="font-bold text-sm text-green-700 mb-1">
                Qualité : {colostrumData.status}
              </p>
            </div>
          )}

          {colostrumData && (
            <div className="bg-[#2C5E43] text-white p-4 rounded-xl shadow-lg mt-2">
              <p className="text-green-200 text-xs font-bold mb-2">
                QUANTITÉ MINIMALE À DISTRIBUER
              </p>
              <p className="text-3xl font-black">
                {colostrumData.quantiteMl} <span className="text-base font-normal">ml</span>
              </p>
              <p className="text-green-200 text-xs mt-1">
                À diviser en 3 ou 4 repas d'environ {colostrumData.repas} ml
              </p>
            </div>
          )}
        </div>

        {/* CHECK-LIST SANTÉ */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            Gestes Sanitaires Immédiats
          </h2>

          {gestes.map((geste, index) => (
            <label
              key={index}
              className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                checklist[index] ? 'bg-green-50 border-green-300' : 'bg-gray-50 border-gray-200'
              }`}
            >
              <input
                type="checkbox"
                checked={checklist[index]}
                onChange={() => handleCheck(index)}
                className="mt-1 w-5 h-5 flex-shrink-0 text-[#2C5E43] rounded focus:ring-[#2C5E43]"
              />
              <span
                className={`text-sm ${
                  checklist[index] ? 'text-green-800 line-through' : 'text-gray-700'
                }`}
              >
                {geste}
              </span>
            </label>
          ))}
        </div>

        <button
          type="submit"
          disabled={!checklist.every(c => c) || !colostrumData || !idMere}
          className="w-full bg-[#2C5E43] hover:bg-[#245035] disabled:bg-gray-400 active:bg-[#1a3b28] text-white font-bold py-4 rounded-xl shadow-lg active:scale-[0.98] transition-all"
        >
          Valider et Programmer Alerte T+35h
        </button>
      </form>
    </div>
  );
};
