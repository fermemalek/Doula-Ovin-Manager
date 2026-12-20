import { uiText } from '../utils/uiText';
// src/birth/BirthDeclarationForm.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { db, type Animal, type Lot, type MiseBasRecord } from '../db';
import { useLanguage } from '../context/LanguageContext';
import { getAnimalDisplayTag } from '../utils/earTag';
import { getTodayLocalYmd } from '../utils/gestation';
import {
  UNKNOWN_PARENT_CODE,
  formatGenealogicalMatricule,
  getParentShortCode,
  peekNextAnnualSequence
} from '../utils/genealogy';
import {
  registerMultipleBirthAtomic,
  type NewLambInput
} from './birthTransaction';

const UNKNOWN_MOTHER_VALUE = '__INCONNUE__';
const UNKNOWN_FATHER_VALUE = '__INCONNU__';
const MIN_BREEDING_AGE_DAYS = 180;

const isEligibleParent = (a: Animal, includeHistorical = false): boolean => {
  if (a.est_mort_ne) return false;
  if (!includeHistorical && (a.statut === 'decede' || a.statut === 'vendu' || a.statut === 'restitue')) return false;
  const refDateStr = a.date_naissance || (a.origine === 'naissance' ? a.date_arrivee : undefined);
  if (!refDateStr) return true;
  const birth = new Date(refDateStr);
  if (isNaN(birth.getTime())) return true;
  const ageDays = (Date.now() - birth.getTime()) / (1000 * 60 * 60 * 24);
  return ageDays >= MIN_BREEDING_AGE_DAYS;
};

interface LambDraft {
  sexe: 'male' | 'femelle' | '';
  etatNaissance: 'vivant' | 'mort_ne';
  poidsType: 'mesure_naissance' | 'estime_naissance' | 'mesure_ulterieur' | 'inconnu';
  poidsKg: string;
  race: string;
  observations: string;
}

const createEmptyLambDraft = (): LambDraft => ({
  sexe: '',
  etatNaissance: 'vivant',
  poidsType: 'mesure_naissance',
  poidsKg: '',
  race: '',
  observations: ''
});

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
  const today = getTodayLocalYmd();

  const [animauxList, setAnimauxList] = useState<Animal[]>([]);
  const [lotsList, setLotsList] = useState<Lot[]>([]);

  // Partie commune de la mise bas
  const [dateNaissance, setDateNaissance] = useState(today);
  const [heureNaissance, setHeureNaissance] = useState('');
  const [idMere, setIdMere] = useState(initialMotherId || '');
  const [idPere, setIdPere] = useState(UNKNOWN_FATHER_VALUE);
  const [motherSearch, setMotherSearch] = useState('');
  const [fatherSearch, setFatherSearch] = useState('');
  const [includeHistoricalParents, setIncludeHistoricalParents] = useState(false);
  const [justificationInconnus, setJustificationInconnus] = useState('');
  const [origineEntree, setOrigineEntree] = useState<'naissance_exploitation' | 'recueilli_origine_inconnue'>(
    'naissance_exploitation'
  );
  const [closeMotherGestation, setCloseMotherGestation] = useState(true);
  const [deroulement, setDeroulement] = useState<MiseBasRecord['deroulement']>('normale');
  const [interventionVet, setInterventionVet] = useState(false);
  const [brixValue, setBrixValue] = useState('');
  const [observationsGenerales, setObservationsGenerales] = useState('');
  const [checklist, setChecklist] = useState([false, false, false, false]);

  // Portée (simple ou multiple)
  const [litterCount, setLitterCount] = useState<number>(1);
  const [lambs, setLambs] = useState<LambDraft[]>([createEmptyLambDraft()]);
  const [nextSeqPreview, setNextSeqPreview] = useState<number>(1);

  const [submissionId, setSubmissionId] = useState(() => `mb-ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const loadInitial = async () => {
      const [animaux, lots] = await Promise.all([db.animals.toArray(), db.lots.toArray()]);
      setAnimauxList(animaux);
      setLotsList(lots);
    };
    void loadInitial();
  }, []);

  useEffect(() => {
    if (initialMotherId) {
      setIdMere(initialMotherId);
      setCloseMotherGestation(true);
      onConsumeInitialMother?.();
    }
  }, [initialMotherId, onConsumeInitialMother]);

  const animalLotMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of lotsList) {
      for (const aid of l.animal_ids) m.set(aid, l.nom);
    }
    return m;
  }, [lotsList]);

  const meresList = useMemo(() => {
    const q = motherSearch.trim().toLowerCase();
    return animauxList.filter(a => {
      if (a.sexe !== 'femelle') return false;
      if (!isEligibleParent(a, includeHistoricalParents)) return false;
      if (!q) return true;
      return (
        getAnimalDisplayTag(a).toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        (a.numero_court || '').includes(q)
      );
    });
  }, [animauxList, motherSearch, includeHistoricalParents]);

  const peresList = useMemo(() => {
    const q = fatherSearch.trim().toLowerCase();
    return animauxList.filter(a => {
      if (a.sexe !== 'male') return false;
      if (!isEligibleParent(a, includeHistoricalParents)) return false;
      if (!q) return true;
      return (
        getAnimalDisplayTag(a).toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        (a.numero_court || '').includes(q)
      );
    });
  }, [animauxList, fatherSearch, includeHistoricalParents]);

  const selectedMother = useMemo(
    () => animauxList.find(a => a.id === idMere) || null,
    [animauxList, idMere]
  );
  const selectedFather = useMemo(
    () => animauxList.find(a => a.id === idPere) || null,
    [animauxList, idPere]
  );

  // Recalculer l'aperçu du compteur séquentiel annuel
  useEffect(() => {
    const year2 = (dateNaissance || today).slice(2, 4);
    const motherKey =
      idMere && idMere !== UNKNOWN_MOTHER_VALUE ? idMere : undefined;
    void peekNextAnnualSequence(motherKey, year2).then(setNextSeqPreview);
  }, [idMere, dateNaissance, today, animauxList.length]);

  const handleLitterCountChange = (count: number) => {
    const clamped = Math.max(1, Math.min(10, count));
    setLitterCount(clamped);
    setLambs(prev => {
      if (prev.length === clamped) return prev;
      if (prev.length < clamped) {
        return [...prev, ...Array.from({ length: clamped - prev.length }, createEmptyLambDraft)];
      }
      return prev.slice(0, clamped);
    });
  };

  const updateLamb = (idx: number, patch: Partial<LambDraft>) => {
    setLambs(prev => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const previewMatricules = useMemo(() => {
    const year2 = (dateNaissance || today).slice(2, 4);
    const mCode =
      idMere && idMere !== UNKNOWN_MOTHER_VALUE && selectedMother
        ? getParentShortCode(selectedMother)
        : UNKNOWN_PARENT_CODE;
    const pCode =
      idPere && idPere !== UNKNOWN_FATHER_VALUE && selectedFather
        ? getParentShortCode(selectedFather)
        : UNKNOWN_PARENT_CODE;
    try {
      return lambs.map((_, i) =>
        formatGenealogicalMatricule({
          birthYearTwoDigits: year2,
          motherShortCode: mCode,
          fatherShortCode: pCode,
          sequenceNumber: nextSeqPreview + i,
          litterSize: lambs.length
        })
      );
    } catch {
      return lambs.map(() => 'Erreur compteur (>99)');
    }
  }, [dateNaissance, today, idMere, idPere, selectedMother, selectedFather, lambs, nextSeqPreview]);

  const bothParentsUnknown =
    idMere === UNKNOWN_MOTHER_VALUE && idPere === UNKNOWN_FATHER_VALUE;

  const colostrumBrix = useMemo(() => {
    const brix = parseFloat(brixValue);
    if (isNaN(brix) || brix < 0) return null;
    if (brix < 22) return { status: 'Mauvais (banque de colostrum conseillée)', isAlert: true, brix };
    if (brix <= 25) return { status: 'Moyen (Surveillance)', isAlert: false, brix };
    if (brix <= 30) return { status: 'Bon', isAlert: false, brix };
    return { status: 'Excellent', isAlert: false, brix };
  }, [brixValue]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    if (!idMere) {
      setErrorMsg('Veuillez sélectionner la mère ou choisir « Mère inconnue ».');
      return;
    }

    const preparedLambs: NewLambInput[] = [];
    for (let i = 0; i < lambs.length; i++) {
      const l = lambs[i];
      if (l.sexe !== 'male' && l.sexe !== 'femelle') {
        setErrorMsg(`Veuillez sélectionner le sexe de l'agneau #${i + 1}.`);
        return;
      }
      const w = l.poidsType === 'inconnu' ? undefined : parseFloat(l.poidsKg);
      if (l.poidsType !== 'inconnu' && (w === undefined || isNaN(w) || w <= 0)) {
        setErrorMsg(`Veuillez saisir un poids valide (> 0 kg) pour l'agneau #${i + 1} ou choisir « Poids inconnu ».`);
        return;
      }
      preparedLambs.push({
        sexe: l.sexe,
        etatNaissance: l.etatNaissance,
        poidsType: l.poidsType,
        poidsKg: w,
        race: l.race.trim() || undefined,
        observations: l.observations.trim() || undefined
      });
    }

    setIsSubmitting(true);
    try {
      const result = await registerMultipleBirthAtomic({
        miseBasId: submissionId,
        dateNaissance,
        heureNaissance: heureNaissance || undefined,
        motherId: idMere === UNKNOWN_MOTHER_VALUE ? undefined : idMere,
        fatherId: idPere === UNKNOWN_FATHER_VALUE ? undefined : idPere,
        justificationParentsInconnus: bothParentsUnknown ? justificationInconnus : undefined,
        origineEntree: bothParentsUnknown ? origineEntree : 'naissance_exploitation',
        deroulement,
        interventionVet,
        observationsGenerales: observationsGenerales || undefined,
        brixMere: colostrumBrix ? colostrumBrix.brix : undefined,
        closeMotherGestation,
        lambs: preparedLambs
      });

      const mats = result.createdLambs.map(l => l.matricule_genealogique || l.id).join(', ');
      alert(
        `Mise bas enregistrée !\n` +
          `• ${result.createdLambs.length} agneau(x) : ${result.livingCount} vivant(s), ${result.stillbornCount} mort-né(s)\n` +
          `• Matricule(s) : ${mats}`
      );

      // Réinitialiser le formulaire et générer un nouvel ID d'idempotence
      const refreshedAnimals = await db.animals.toArray();
      setAnimauxList(refreshedAnimals);
      setSubmissionId(`mb-ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`);
      setDateNaissance(today);
      setHeureNaissance('');
      setIdMere('');
      setIdPere(UNKNOWN_FATHER_VALUE);
      setJustificationInconnus('');
      setLitterCount(1);
      setLambs([createEmptyLambDraft()]);
      setBrixValue('');
      setObservationsGenerales('');
      setInterventionVet(false);
      setDeroulement('normale');
      setChecklist([false, false, false, false]);
    } catch (err: any) {
      setErrorMsg(err?.message || "Erreur lors de l'enregistrement de la naissance.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const gestes = [
    'Dégagement des voies respiratoires (nez et bouche).',
    'Désinfection du cordon ombilical (Iode à 7%).',
    'Vérification de la tétine de la mère (retirer le bouchon de cire).',
    'Aide à la première tétée (dans les 2 premières heures).'
  ];

  return (
    <div className="bg-gray-50 min-h-screen pb-10 overflow-x-hidden">
      <header className={`bg-[#2C5E43] text-white p-4 sticky top-0 z-10 shadow-md ${isRtl ? 'pr-14' : 'pl-14'}`}>
        <h1 className="text-lg font-bold">
          {isAr ? 'بروتوكول الولادة' : 'Protocole Agnelage & Naissances'}
        </h1>
        <p className="text-xs text-green-200">
          {isAr ? 'تصريح بولادة مفردة أو متعددة' : 'Déclaration simple ou multiple • Matricule généalogique'}
        </p>
      </header>

      <form onSubmit={handleSubmit} className="p-4 space-y-5 max-w-2xl mx-auto">
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold p-3 rounded-xl">
            {errorMsg}
          </div>
        )}

        {/* 1. Date & Heure réelles de naissance */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            {uiText("1. Date réelle de mise bas")}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                {uiText("Date réelle de naissance *")}
              </label>
              <input
                type="date"
                required
                max={today}
                value={dateNaissance}
                onChange={e => setDateNaissance(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-bold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                {uiText("Heure de naissance (facultative)")}
              </label>
              <input
                type="time"
                value={heureNaissance}
                onChange={e => setHeureNaissance(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
          </div>
        </div>

        {/* 2. Identification de la mère et du père */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
              {uiText("2. Parenté & Filiation")}
            </h2>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-600 cursor-pointer">
              <input
                type="checkbox"
                checked={includeHistoricalParents}
                onChange={e => setIncludeHistoricalParents(e.target.checked)}
                className="rounded"
              />
              {uiText("Inclure parents vendus / décédés")}
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-700">{uiText("Mère *")}</label>
              <input
                type="text"
                value={motherSearch}
                onChange={e => setMotherSearch(e.target.value)}
                placeholder={uiText("Rechercher par boucle ou matricule...")}
                className="w-full border border-gray-200 bg-gray-50 rounded-lg px-2.5 py-1.5 text-xs"
              />
              <select
                required
                value={idMere}
                onChange={e => setIdMere(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2.5 text-sm bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              >
                <option value="">{uiText("Sélectionner la mère")}</option>
                {meresList.map(a => {
                  const lotNom = animalLotMap.get(a.id);
                  return (
                    <option key={a.id} value={a.id}>
                      {getAnimalDisplayTag(a)} ({a.race || 'N/C'})
                      {lotNom ? ` · ${lotNom}` : ''}
                      {a.est_gestante ? ' · Gestante' : ''}
                    </option>
                  );
                })}
                <option value={UNKNOWN_MOTHER_VALUE}>{uiText("Mère inconnue (cas exceptionnel)")}</option>
              </select>

              {selectedMother && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2 text-[11px] text-emerald-900 space-y-1">
                  <p className="font-bold">
                    {uiText("Brebis")} {getAnimalDisplayTag(selectedMother)} {uiText("• Lot :")} {animalLotMap.get(selectedMother.id) || 'Réserve'}
                  </p>
                  {selectedMother.est_gestante && (
                    <label className="flex items-center gap-2 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={closeMotherGestation}
                        onChange={e => setCloseMotherGestation(e.target.checked)}
                        className="w-4 h-4 text-[#2C5E43] rounded"
                      />
                      <span className="font-semibold text-pink-900">
                        {uiText("Clôturer le suivi de gestation (agnelage effectué)")}
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-700">{uiText("Père")}</label>
              <input
                type="text"
                value={fatherSearch}
                onChange={e => setFatherSearch(e.target.value)}
                placeholder={uiText("Rechercher bélier par boucle...")}
                className="w-full border border-gray-200 bg-gray-50 rounded-lg px-2.5 py-1.5 text-xs"
              />
              <select
                value={idPere}
                onChange={e => setIdPere(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-2.5 text-sm bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              >
                <option value={UNKNOWN_FATHER_VALUE}>{uiText("Père inconnu (code 0)")}</option>
                {peresList.map(a => (
                  <option key={a.id} value={a.id}>
                    {getAnimalDisplayTag(a)} ({a.race || 'N/C'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {bothParentsUnknown && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2">
              <p className="text-xs font-extrabold text-amber-900">
                {uiText("⚠️ Procédure exceptionnelle : les deux parents sont inconnus")}
              </p>
              <select
                value={origineEntree}
                onChange={e => setOrigineEntree(e.target.value as any)}
                className="w-full border border-amber-300 bg-white rounded-lg p-2 text-xs font-bold"
              >
                <option value="naissance_exploitation">{uiText("Naissance dans l'exploitation (confusion / sans identification)")}</option>
                <option value="recueilli_origine_inconnue">{uiText("Entrée d'un animal recueilli d'origine inconnue")}</option>
              </select>
              <input
                type="text"
                required={bothParentsUnknown}
                value={justificationInconnus}
                onChange={e => setJustificationInconnus(e.target.value)}
                placeholder={uiText("Justification obligatoire (ex: agneau retrouvé sans boucle, confusion de mise bas...)")}
                className="w-full border border-amber-300 bg-white rounded-lg p-2 text-xs"
              />
            </div>
          )}
        </div>

        {/* 3. Taille de la portée & Fiches individuelles */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            {uiText("3. Portée (Simple ou Multiple)")}
          </h2>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-xs font-bold">
            {[
              { n: 1, label: 'Simple (1)' },
              { n: 2, label: 'Jumeaux (2)' },
              { n: 3, label: 'Triplés (3)' },
              { n: 4, label: 'Quadruplés (4)' },
              { n: 5, label: 'Quintuplés (5)' }
            ].map(opt => (
              <button
                key={opt.n}
                type="button"
                onClick={() => handleLitterCountChange(opt.n)}
                className={`py-2 px-2 rounded-lg border transition-colors ${
                  litterCount === opt.n
                    ? 'bg-[#2C5E43] text-white border-[#2C5E43]'
                    : 'bg-white text-slate-700 border-gray-200'
                }`}
              >
                {isAr ? ['','مولود واحد','توأم','ثلاثة مواليد','أربعة مواليد','خمسة مواليد'][opt.n] : opt.label}
              </button>
            ))}
            <input
              type="number"
              min="1"
              max="10"
              value={litterCount}
              onChange={e => handleLitterCountChange(parseInt(e.target.value, 10) || 1)}
              className="border border-gray-300 rounded-lg p-2 text-center font-bold"
              title={uiText("Autre nombre")}
            />
          </div>

          <div className="space-y-3">
            {lambs.map((lamb, idx) => (
              <div key={idx} className="border border-gray-200 bg-gray-50/70 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    {uiText("Agneau #")}{idx + 1}
                  </span>
                  <span className="text-xs font-mono font-extrabold bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-full">
                    {previewMatricules[idx]}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 mb-1">{uiText("Sexe *")}</label>
                    <select
                      required
                      value={lamb.sexe}
                      onChange={e => updateLamb(idx, { sexe: e.target.value as any })}
                      className="w-full border border-gray-300 bg-white rounded-lg p-2 text-xs font-bold"
                    >
                      <option value="">{uiText("Choisir...")}</option>
                      <option value="male">{uiText("Mâle")}</option>
                      <option value="femelle">{uiText("Femelle")}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 mb-1">{uiText("État à la naissance *")}</label>
                    <select
                      value={lamb.etatNaissance}
                      onChange={e => updateLamb(idx, { etatNaissance: e.target.value as any })}
                      className={`w-full border rounded-lg p-2 text-xs font-bold ${
                        lamb.etatNaissance === 'mort_ne'
                          ? 'border-red-300 bg-red-50 text-red-800'
                          : 'border-gray-300 bg-white text-emerald-800'
                      }`}
                    >
                      <option value="vivant">{isAr ? "حيّ" : "Vivant"}</option>
                      <option value="mort_ne">{isAr ? "مولود ميت (يُحفظ في السجل دون إضافته للقطيع)" : "Mort-né (historique sans stock)"}</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 mb-1">{uiText("Type de poids")}</label>
                    <select
                      value={lamb.poidsType}
                      onChange={e => updateLamb(idx, { poidsType: e.target.value as any })}
                      className="w-full border border-gray-300 bg-white rounded-lg p-2 text-xs font-semibold"
                    >
                      <option value="mesure_naissance">{uiText("Mesuré à la naissance")}</option>
                      <option value="estime_naissance">{uiText("Estimé à la naissance")}</option>
                      <option value="mesure_ulterieur">{uiText("Mesuré ultérieurement")}</option>
                      <option value="inconnu">{uiText("Poids inconnu")}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 mb-1">
                      {uiText("Poids (kg)")} {lamb.poidsType !== 'inconnu' ? '*' : ''}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      disabled={lamb.poidsType === 'inconnu'}
                      required={lamb.poidsType !== 'inconnu'}
                      value={lamb.poidsKg}
                      onChange={e => updateLamb(idx, { poidsKg: e.target.value })}
                      placeholder={lamb.poidsType === 'inconnu' ? 'Inconnu' : 'Ex: 3.5'}
                      className="w-full border border-gray-300 bg-white disabled:bg-gray-100 rounded-lg p-2 text-xs font-bold"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  value={lamb.observations}
                  onChange={e => updateLamb(idx, { observations: e.target.value })}
                  placeholder={`Observations pour l'agneau #${idx + 1} (optionnel)`}
                  className="w-full border border-gray-200 bg-white rounded-lg p-2 text-xs"
                />
              </div>
            ))}
          </div>
        </div>

        {/* 4. Déroulement, Colostrum & Gestes */}
        <div className="bg-white p-4 rounded-xl shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            {uiText("4. Déroulement & Colostrum (facultatif)")}
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">{uiText("Déroulement")}</label>
              <select
                value={deroulement}
                onChange={e => setDeroulement(e.target.value as any)}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs font-bold bg-white"
              >
                <option value="normale">{uiText("Mise bas normale")}</option>
                <option value="assistee">{uiText("Assistée par l'éleveur")}</option>
                <option value="dystocie">{uiText("Difficile (dystocie)")}</option>
                <option value="cesarienne">{uiText("Césarienne")}</option>
                <option value="autre">{uiText("Autre")}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">{uiText("Score Brix (%)")}</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="50"
                value={brixValue}
                onChange={e => setBrixValue(e.target.value)}
                placeholder={uiText("Ex: 26")}
                className="w-full border border-gray-300 rounded-lg p-2 text-xs font-bold"
              />
            </div>
          </div>

          {colostrumBrix && (
            <p className={`text-xs font-bold p-2 rounded-lg ${colostrumBrix.isAlert ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>
              {uiText("Colostrum Brix")} {colostrumBrix.brix}% : {colostrumBrix.status}
            </p>
          )}

          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={interventionVet}
              onChange={e => setInterventionVet(e.target.checked)}
              className="w-4 h-4 text-[#2C5E43] rounded"
            />
            {uiText("Intervention du vétérinaire lors de la mise bas")}
          </label>

          <textarea
            rows={2}
            value={observationsGenerales}
            onChange={e => setObservationsGenerales(e.target.value)}
            placeholder={uiText("Observations générales sur la mise bas...")}
            className="w-full border border-gray-300 rounded-lg p-2 text-xs"
          />

          <div className="pt-1 space-y-1.5">
            <p className="text-[11px] font-bold text-gray-500 uppercase">{uiText("Gestes d'urgence néonatale")}</p>
            {gestes.map((g, i) => (
              <label key={i} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checklist[i]}
                  onChange={() =>
                    setChecklist(prev => prev.map((v, idx) => (idx === i ? !v : v)))
                  }
                  className="w-4 h-4 text-[#2C5E43] rounded"
                />
                <span>{isAr ? ['تنظيف مجرى التنفس (الأنف والفم).','تطهير الحبل السري (يود 7٪).','فحص حلمة الأم (إزالة السدادة الشمعية).','المساعدة على الرضاعة الأولى خلال أول ساعتين.'][i] || g : g}</span>
              </label>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full bg-[#2C5E43] hover:bg-[#245035] disabled:bg-gray-300 text-white font-bold py-4 rounded-xl shadow-md transition-colors"
        >
          {isSubmitting
            ? isAr ? 'جارٍ الحفظ…' : 'Enregistrement atomique en cours...'
            : isAr ? `تسجيل الولادة (عدد المواليد ${litterCount})` : `Enregistrer la mise bas (${litterCount} agneau${litterCount > 1 ? 'x' : ''})`}
        </button>
      </form>
    </div>
  );
};
