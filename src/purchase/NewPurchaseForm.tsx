// src/purchase/NewPurchaseForm.tsx
import React, { useState, useMemo } from 'react';
import { db } from '../db';
import { calculateAnimalNeeds } from './inraEngine';
import { genererChronoAutomatique } from '../utils/chrono';
import { useLanguage } from '../context/LanguageContext';
import { computeExpectedLambingDate } from '../utils/gestation';
import { findAnimalByEarTag, normalizeEarTag } from '../utils/earTag';
import { BatchPurchaseForm } from './BatchPurchaseForm';

export const NewPurchaseForm = () => {
  const { language, isRtl } = useLanguage();
  const isAr = language === 'ar';

  const [purchaseMode, setPurchaseMode] = useState<'individuel' | 'lot'>('individuel');

  const [poids, setPoids] = useState<string>('');
  const [sexe, setSexe] = useState<'male' | 'femelle' | ''>('');
  const [dateArrivee, setDateArrivee] = useState(new Date().toISOString().split('T')[0]);
  const [anneeMatricule, setAnneeMatricule] = useState(new Date().getFullYear().toString().slice(-2));
  const [wilayaMatricule, setWilayaMatricule] = useState('');
  const [chronoAuto, setChronoAuto] = useState('00000');
  const [race, setRace] = useState('');
  const [prix, setPrix] = useState('');
  const [provenance, setProvenance] = useState('');
  const [hauteur, setHauteur] = useState('');
  const [longueur, setLongueur] = useState('');
  const [signes, setSignes] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [dateNaissance, setDateNaissance] = useState('');
  const [estGestante, setEstGestante] = useState(false);
  const [moisGestation, setMoisGestation] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const besoins = useMemo(() => {
    const poidsNum = parseFloat(poids);
    if (isNaN(poidsNum) || poidsNum <= 0) return null;
    return calculateAnimalNeeds(poidsNum);
  }, [poids]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhoto(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDateArrivee(val);
    if (val) {
      setAnneeMatricule(val.substring(2, 4));
    }
  };

  const handleWilayaChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setWilayaMatricule(val);
    if (val.length === 2) {
      const nouveauChrono = await genererChronoAutomatique(anneeMatricule, val);
      setChronoAuto(nouveauChrono);
    } else {
      setChronoAuto('00000');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const poidsNum = parseFloat(poids);
    if (isNaN(poidsNum) || poidsNum <= 0) {
      setErrorMsg(
        isAr
          ? 'يجب أن يكون الوزن الأولي أكبر من 0 كغ.'
          : 'Le poids initial doit être strictement supérieur à 0 kg.'
      );
      return;
    }

    const prixNum = prix ? parseFloat(prix) : 0;
    if (isNaN(prixNum) || prixNum < 0) {
      setErrorMsg(
        isAr
          ? 'لا يمكن أن يكون سعر الشراء سالباً.'
          : 'Le prix d\'achat ne peut pas être négatif.'
      );
      return;
    }

    if (!sexe) {
      setErrorMsg(isAr ? 'يرجى تحديد الجنس.' : 'Veuillez sélectionner le sexe.');
      return;
    }

    const cleanChrono = chronoAuto.trim();
    if (!cleanChrono) {
      setErrorMsg(isAr ? 'يرجى إدخال الرقم التسلسلي.' : 'Veuillez saisir le numéro séquentiel.');
      return;
    }

    const idBoucleFinal = normalizeEarTag(`${anneeMatricule.trim()}-${wilayaMatricule.trim()}-${cleanChrono}`);

    const existant = await findAnimalByEarTag(idBoucleFinal);
    if (existant) {
      setErrorMsg(
        isAr
          ? `الرقم التسلسلي ${idBoucleFinal} موجود بالفعل في القطيع.`
          : `Le numéro de boucle ${idBoucleFinal} existe déjà dans le troupeau.`
      );
      return;
    }

    let moisGestNum: number | undefined;
    let dateConstat: string | undefined;
    let dateAgnelagePrevue: string | undefined;

    if (sexe === 'femelle' && estGestante) {
      const m = parseFloat(moisGestation);
      if (isNaN(m) || m < 0 || m > 6) {
        setErrorMsg(
          isAr
            ? 'يرجى إدخال عدد أشهر الحمل بين 0 و 6 أشهر.'
            : 'Veuillez saisir un nombre de mois de gestation entre 0 et 6 mois.'
        );
        return;
      }
      moisGestNum = m;
      dateConstat = new Date().toISOString().split('T')[0];
      dateAgnelagePrevue = computeExpectedLambingDate(m, dateConstat);
    }

    try {
      await db.animals.add({
        id: idBoucleFinal,
        origine: 'achat',
        sexe: sexe as 'male' | 'femelle',
        race,
        poids_initial: poidsNum,
        date_arrivee: dateArrivee,
        prix_achat: prixNum,
        provenance,
        date_naissance: dateNaissance || undefined,
        gabarit: {
          hauteur: Math.max(0, parseFloat(hauteur) || 0),
          longueur: Math.max(0, parseFloat(longueur) || 0)
        },
        signes,
        photo: photo || undefined,
        statut: 'stock',
        etat_sante: 'sain',
        est_gestante: sexe === 'femelle' ? estGestante : false,
        mois_gestation: moisGestNum,
        date_constat_gestation: dateConstat,
        date_agnelage_prevue: dateAgnelagePrevue,
        date_creation: new Date().toISOString()
      });

      alert(
        isAr
          ? `تم حفظ الحيوان ${idBoucleFinal} بنجاح!`
          : `Mouton ${idBoucleFinal} sauvegardé avec succès dans la base !`
      );

      setAnneeMatricule(new Date().getFullYear().toString().slice(-2));
      setWilayaMatricule('');
      setChronoAuto('00000');
      setRace('');
      setPoids('');
      setPrix('');
      setProvenance('');
      setHauteur('');
      setLongueur('');
      setSignes('');
      setPhoto(null);
      setSexe('');
      setDateNaissance('');
      setEstGestante(false);
      setMoisGestation('');
    } catch (error) {
      console.error('Erreur de sauvegarde :', error);
      setErrorMsg(
        isAr
          ? 'خطأ أثناء الحفظ (تأكد من عدم تكرار الرقم التسلسلي).'
          : 'Erreur lors de la sauvegarde (vérifiez que ce matricule n\'existe pas déjà).'
      );
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-8 overflow-x-hidden">
      <header
        className={`bg-[#2C5E43] text-white p-4 sticky top-0 z-10 shadow-md ${
          isRtl ? 'pr-14' : 'pl-14'
        }`}
      >
        <h1 className="text-lg font-bold">{isAr ? 'شراء جديد' : 'Nouvel Achat'}</h1>
        <p className="text-xs text-green-200">
          {purchaseMode === 'lot'
            ? isAr
              ? 'شراء جماعي (دفعة نعاج / خراف)'
              : 'Achat par lot (brebis, moutons ou mixte)'
            : isAr
            ? 'تسجيل فردي للحيوان'
            : 'Enregistrement individuel'}
        </p>
        <div className="grid grid-cols-2 gap-1.5 mt-3 bg-black/15 p-1 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setPurchaseMode('individuel')}
            className={`py-2 rounded-lg transition-colors ${
              purchaseMode === 'individuel'
                ? 'bg-white text-[#2C5E43] shadow-sm'
                : 'text-green-100'
            }`}
          >
            {isAr ? 'شراء فردي' : 'Achat individuel'}
          </button>
          <button
            type="button"
            onClick={() => setPurchaseMode('lot')}
            className={`py-2 rounded-lg transition-colors ${
              purchaseMode === 'lot'
                ? 'bg-white text-[#2C5E43] shadow-sm'
                : 'text-green-100'
            }`}
          >
            {isAr ? 'شراء بالدفعة (جملة)' : 'Achat par lot'}
          </button>
        </div>
      </header>

      {purchaseMode === 'lot' ? (
        <BatchPurchaseForm />
      ) : (
      <form onSubmit={handleSubmit} className="p-4 space-y-5 max-w-2xl mx-auto">
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold p-3 rounded-xl">
            {errorMsg}
          </div>
        )}

        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            {isAr ? 'التعريف' : 'Identification'}
          </h2>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {isAr ? 'الرقم التسلسلي الفريد (AA-WW-CCCCC) *' : 'Matricule Unique (AA-WW-CCCCC) *'}
            </label>
            <div className="flex items-center gap-1.5 min-w-0">
              <input
                type="text"
                maxLength={2}
                required
                value={anneeMatricule}
                onChange={e => setAnneeMatricule(e.target.value)}
                className="w-14 flex-shrink-0 text-center border border-gray-300 rounded-lg p-2.5 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                placeholder="26"
              />
              <span className="text-gray-500 font-bold">-</span>
              <input
                type="text"
                maxLength={2}
                required
                value={wilayaMatricule}
                onChange={handleWilayaChange}
                className="w-14 flex-shrink-0 text-center border border-gray-300 rounded-lg p-2.5 font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                placeholder="17"
              />
              <span className="text-gray-500 font-bold">-</span>
              <input
                type="text"
                required
                value={chronoAuto}
                onChange={e => setChronoAuto(e.target.value)}
                placeholder="00001"
                className="flex-1 min-w-0 text-center border border-gray-300 bg-white rounded-lg p-2.5 font-bold text-gray-800 outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
            <p className="text-[10px] text-gray-400 mt-1">
              {isAr ? 'السنة - الولاية - الرقم التسلسلي (قابل للتعديل)' : 'Année - Wilaya - Numéro séquentiel (modifiable)'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {isAr ? 'السلالة' : 'Race'}
              </label>
              <input
                type="text"
                list="races-list"
                value={race}
                onChange={e => setRace(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
                placeholder={isAr ? 'اختر أو أدخل السلالة' : 'Sélectionner ou saisir une race'}
              />
              <datalist id="races-list">
                <option value="Ouled Djellal" />
                <option value="Hamra" />
                <option value="Rhemra" />
                <option value="Barberine" />
                <option value="D'man" />
              </datalist>
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {isAr ? 'تاريخ الوصول' : "Date d'arrivée"}
              </label>
              <input
                type="date"
                value={dateArrivee}
                onChange={handleDateChange}
                className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {isAr ? 'المصدر' : 'Provenance'}
              </label>
              <input
                type="text"
                value={provenance}
                onChange={e => setProvenance(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]"
                placeholder={isAr ? 'مثال: سوق الجلفة' : 'Ex: Marché de Djelfa'}
              />
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {isAr ? 'تاريخ الميلاد (أو تقديري)' : 'Date de naissance (ou estimation)'}
              </label>
              <input
                type="date"
                value={dateNaissance}
                onChange={e => setDateNaissance(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {isAr ? 'الجنس *' : 'Sexe *'}
            </label>
            <div className="flex gap-6 mt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="sexeAchat"
                  value="male"
                  checked={sexe === 'male'}
                  onChange={() => setSexe('male')}
                  className="w-4 h-4 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300"
                  required
                />
                <span className="text-sm font-medium text-gray-700">
                  {isAr ? 'ذكر' : 'Mâle'}
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="sexeAchat"
                  value="femelle"
                  checked={sexe === 'femelle'}
                  onChange={() => setSexe('femelle')}
                  className="w-4 h-4 text-[#2C5E43] focus:ring-[#2C5E43] border-gray-300"
                  required
                />
                <span className="text-sm font-medium text-gray-700">
                  {isAr ? 'أنثى' : 'Femelle'}
                </span>
              </label>
            </div>
          </div>

          {sexe === 'femelle' && (
            <div className="bg-pink-50/70 border border-pink-200 rounded-xl p-3.5 space-y-3">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={estGestante}
                  onChange={e => setEstGestante(e.target.checked)}
                  className="w-4 h-4 text-[#2C5E43] rounded"
                />
                <span className="text-sm font-bold text-pink-900">
                  {isAr ? 'النعجة حامل (مدة الحمل 6 أشهر)' : 'Brebis gestante (gestation 6 mois)'}
                </span>
              </label>

              {estGestante && (
                <div className="space-y-2">
                  <div>
                    <label className="block text-xs font-bold text-pink-800 mb-1">
                      {isAr ? 'كم شهر من الحمل؟ (0 إلى 6) *' : 'Combien de mois de gestation ? (0 à 6) *'}
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="6"
                      required={estGestante}
                      value={moisGestation}
                      onChange={e => setMoisGestation(e.target.value)}
                      placeholder="Ex: 3"
                      className="w-full border border-pink-300 bg-white rounded-lg p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                    />
                  </div>
                  {moisGestation !== '' && !isNaN(parseFloat(moisGestation)) && parseFloat(moisGestation) >= 0 && parseFloat(moisGestation) <= 6 && (
                    <p className="text-xs font-semibold text-pink-900 bg-white/80 rounded-lg px-2.5 py-1.5 border border-pink-100">
                      📅 {isAr ? 'تاريخ الولادة المتوقع (تذكير تلقائي): ' : "Agnelage prévu (rappel auto) : "}
                      <strong>
                        {new Date(`${computeExpectedLambingDate(parseFloat(moisGestation))}T00:00:00`).toLocaleDateString('fr-FR')}
                      </strong>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            {isAr ? 'المورفولوجيا والوزن' : 'Morphologie'}
          </h2>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <label className="w-20 h-20 flex-shrink-0 bg-gray-100 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:bg-gray-50 transition-colors overflow-hidden">
              {photo ? (
                <img src={photo} alt="Mouton" className="w-full h-full object-cover" />
              ) : (
                <>
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  <span className="text-[10px] text-gray-400 mt-1">{isAr ? 'صورة' : 'Photo'}</span>
                </>
              )}
              <input type="file" accept="image/*" capture="environment" onChange={handlePhotoChange} className="hidden" />
            </label>

            <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-gray-500 mb-1">
                  {isAr ? 'الوزن الأولي (كغ) *' : 'Poids Initial (kg) *'}
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  value={poids}
                  onChange={e => setPoids(e.target.value)}
                  className="w-full border-2 border-[#2C5E43] rounded-lg p-3 font-bold text-lg text-center outline-none"
                  placeholder="0.0"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-gray-500 mb-1">
                  {isAr ? 'سعر الشراء (دج)' : 'Prix Achat (DZD)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={prix}
                  onChange={e => setPrix(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  placeholder="0"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-gray-500 mb-1">
                {isAr ? 'محيط الصدر (سم)' : 'Hauteur Tour Poitrine (cm)'}
              </label>
              <input
                type="number"
                min="0"
                value={hauteur}
                onChange={e => setHauteur(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-gray-500 mb-1">
                {isAr ? 'طول الجسم (سم)' : 'Longueur Corps (cm)'}
              </label>
              <input
                type="number"
                min="0"
                value={longueur}
                onChange={e => setLongueur(e.target.value)}
                className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              {isAr ? 'علامات مميزة' : 'Signes distinctifs'}
            </label>
            <input
              type="text"
              value={signes}
              onChange={e => setSignes(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-3 outline-none focus:ring-2 focus:ring-[#2C5E43]"
              placeholder={isAr ? 'بقعة سوداء، قرن مكسور...' : 'Tâche noire, corne cassée...'}
            />
          </div>
        </div>

        {besoins && (
          <div className="bg-[#2C5E43] text-white p-4 rounded-xl shadow-lg">
            <h2 className="text-sm font-bold text-green-200 uppercase tracking-wider mb-3 flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg>
              {isAr ? 'الاحتياجات المقدرة (صيانة)' : 'Besoins Estimés (Entretien)'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              <div className="flex justify-between bg-white/10 rounded px-2.5 py-1.5">
                <span className="text-green-200">Poids Métab. (W0.75)</span>
                <span className="font-bold">{besoins.poidsMetabolique}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2.5 py-1.5">
                <span className="text-green-200">UFL / jour</span>
                <span className="font-bold">{besoins.uflJour}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2.5 py-1.5">
                <span className="text-green-200">PDI (g/jour)</span>
                <span className="font-bold">{besoins.pdiJour}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2.5 py-1.5">
                <span className="text-green-200">Ca (g/jour)</span>
                <span className="font-bold">{besoins.calciumJour}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2.5 py-1.5">
                <span className="text-green-200">P (g/jour)</span>
                <span className="font-bold">{besoins.phosphoreJour}</span>
              </div>
              <div className="flex justify-between bg-white/10 rounded px-2.5 py-1.5">
                <span className="text-green-200">Ingest. (kg MS)</span>
                <span className="font-bold">{besoins.capaciteIngestionKgMS}</span>
              </div>
            </div>
          </div>
        )}

        <button
          type="submit"
          className="w-full bg-[#2C5E43] hover:bg-[#245035] active:bg-[#1a3b28] text-white font-bold py-4 rounded-xl shadow-lg active:scale-[0.98] transition-all"
        >
          {isAr ? 'تسجيل الشراء' : "Enregistrer l'achat"}
        </button>
      </form>
      )}
    </div>
  );
};
