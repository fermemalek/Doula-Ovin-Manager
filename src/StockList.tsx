import { uiText } from './utils/uiText';
import { useState, useEffect } from 'react';
import { db, type Animal, type Lot } from './db';
import { useLanguage } from './context/LanguageContext';
import { AnimalObservationsSection } from './vet/AnimalObservationsSection';
import { getCurrentGestationMonths, evaluateGestationEligibility } from './utils/gestation';
import { declareAnimalDeceased } from './utils/animalLifecycle';
import { getAnimalDisplayTag } from './utils/earTag';
import { updateAnimalAndAssignLotAtomic } from './utils/lotAssignment';
import { formatAnimalCount } from './utils/pluralize';
import { getAnimalVisualTheme } from './utils/animalColors';
import { AnimalColorLegend } from './components/AnimalColorLegend';
import {
  GestationSection,
  createInitialGestationFormValue,
  buildAnimalGestationPatch,
  type GestationFormValue
} from './components/GestationSection';

const getAgeText = (dateString: string | undefined, language: string): string => {
  if (!dateString) return language === 'ar' ? "العمر غير محدد" : "Âge N/C";
  const birth = new Date(dateString);
  const now = new Date();
  const months = Math.floor((now.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
  if (months < 12) return language === 'ar' ? `${months} شهر` : `${months} mois`;
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  if (language === 'ar') {
    return `${years} سنة${remainingMonths > 0 ? ` و${remainingMonths}ش` : ''}`;
  }
  return `${years}an${remainingMonths > 0 ? ` ${remainingMonths}m` : ''}`;
};

export const StockList = () => {
  const { t, language } = useLanguage();
  const [animaux, setAnimaux] = useState<Animal[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedAnimal, setSelectedAnimal] = useState<Animal | null>(null);

  // States pour la modification de tous les champs
  const [editId, setEditId] = useState('');
  const [editSexe, setEditSexe] = useState<'male' | 'femelle' | ''>('');
  const [editOrigine, setEditOrigine] = useState<'achat' | 'naissance'>('achat');
  const [editRace, setEditRace] = useState('');
  const [editPoids, setEditPoids] = useState('');
  const [editDateArrivee, setEditDateArrivee] = useState('');
  const [editPrixAchat, setEditPrixAchat] = useState('');
  const [editProvenance, setEditProvenance] = useState('');
  const [editHauteur, setEditHauteur] = useState('');
  const [editLongueur, setEditLongueur] = useState('');
  const [editSignes, setEditSignes] = useState('');
  const [editBrixMere, setEditBrixMere] = useState('');
  const [editIdMere, setEditIdMere] = useState('');
  const [editIdPere, setEditIdPere] = useState('');
  const [editDateNaissance, setEditDateNaissance] = useState('');
  const [ageEnMois, setAgeEnMois] = useState('');
  const [editStatut, setEditStatut] = useState<Animal['statut']>('stock');
  const [availableLots, setAvailableLots] = useState<Lot[]>([]);
  const [selectedTargetLotId, setSelectedTargetLotId] = useState<number | 'auto'>('auto');
  const [gestationForm, setGestationForm] = useState<GestationFormValue>(() => createInitialGestationFormValue());

  useEffect(() => {
    const loadStock = async () => {
      const [stock, lots] = await Promise.all([
        db.animals.where('statut').equals('stock').toArray(),
        db.lots.toArray()
      ]);
      setAnimaux(stock);
      setAvailableLots(lots);
      setLoading(false);
    };
    loadStock();
  }, []);

  const openDetails = (animal: Animal) => {
    setSelectedAnimal(animal);
    setEditId(getAnimalDisplayTag(animal));
    setEditSexe(animal.sexe);
    setEditOrigine(animal.origine);
    setEditRace(animal.race);
    setEditPoids(animal.poids_initial.toString());
    setEditDateArrivee(animal.date_arrivee ? animal.date_arrivee.split('T')[0] : '');
    setEditPrixAchat(animal.prix_achat ? animal.prix_achat.toString() : '');
    setEditProvenance(animal.provenance || '');
    setEditHauteur(animal.gabarit?.hauteur ? animal.gabarit.hauteur.toString() : '');
    setEditLongueur(animal.gabarit?.longueur ? animal.gabarit.longueur.toString() : '');
    setEditSignes(animal.signes || '');
    setEditBrixMere(animal.brix_mere ? animal.brix_mere.toString() : '');
    setEditIdMere(animal.id_mere || '');
    setEditIdPere(animal.id_pere || '');
    setEditDateNaissance(animal.date_naissance ? animal.date_naissance.split('T')[0] : '');
    if (animal.date_naissance) {
      const birth = new Date(animal.date_naissance);
      const now = new Date();
      const months = Math.floor((now.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
      setAgeEnMois(months > 0 ? months.toString() : '0');
    } else {
      setAgeEnMois('');
    }
    setEditStatut(animal.statut);
    setSelectedTargetLotId('auto');
    setGestationForm(createInitialGestationFormValue(animal));
  };

  const handleDeclareDeath = async () => {
    if (!selectedAnimal) return;
    const cause = window.prompt(
      language === 'ar' ? `تسجيل نفوق الحيوان ${selectedAnimal.id}؟ سيُزال من القطيع الحي وتُغلق تذكيراته. أدخل السبب اختياريًا ثم اضغط موافق للتأكيد.` : `Déclarer le décès de l'animal ${selectedAnimal.id} ?\nIl sera retiré du cheptel vivant et ses rappels seront clôturés.\nCause (optionnelle, cliquez OK pour confirmer) :`,
      ''
    );
    if (cause === null) return;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    await declareAnimalDeceased(selectedAnimal.id, today, cause);
    setAnimaux(animaux.filter(a => a.id !== selectedAnimal.id));
    setSelectedAnimal(null);
    alert(language === "ar" ? `تم تسجيل نفوق ${selectedAnimal.id}.` : `Décès enregistré pour ${selectedAnimal.id}.`);
  };

  const handleDelete = async () => {
    if (!selectedAnimal) return;
    const promptMsg = language === 'ar'
      ? `حذف الحيوان ${selectedAnimal.id} نهائياً؟\nاكتب 'o' أو '0' للتأكيد :`
      : `Supprimer définitivement l'animal ${selectedAnimal.id} ?\nTapez 'o' ou '0' pour confirmer :`;
    
    const cancelMsg = language === 'ar'
      ? "تم إلغاء الحذف (الرمز غير صحيح)."
      : "Suppression annulée (code incorrect).";

    const confirmCode = window.prompt(promptMsg);
    const cleanCode = confirmCode?.trim().toLowerCase();
    if (cleanCode !== 'o' && cleanCode !== '0') {
      alert(cancelMsg);
      return;
    }
    await db.animals.delete(selectedAnimal.id);
    setAnimaux(animaux.filter(a => a.id !== selectedAnimal.id));
    setSelectedAnimal(null);
  };

  const calculerDateDepuisAge = (mois: string) => {
    const nombreMois = parseInt(mois);
    if (isNaN(nombreMois) || nombreMois <= 0) return '';
    
    const aujourdHui = new Date();
    // La soustraction mathématique des mois (JavaScript gère automatiquement le changement d'année)
    const dateEstimee = new Date(aujourdHui.getFullYear(), aujourdHui.getMonth() - nombreMois, aujourdHui.getDate());
    
    // Formatage en YYYY-MM-DD pour l'input type="date"
    return dateEstimee.toISOString().split('T')[0];
  };

  const handleUpdate = async () => {
    if (!selectedAnimal) return;
    if (!editId.trim()) {
      alert(uiText("Le matricule unique est obligatoire."));
      return;
    }
    const nouveauPoids = parseFloat(editPoids);
    if (isNaN(nouveauPoids) || nouveauPoids <= 0) {
      alert(uiText("Poids invalide"));
      return;
    }

    const gestationEligibility = evaluateGestationEligibility({
      sexe: (editSexe || selectedAnimal.sexe) as 'male' | 'femelle',
      statut: editStatut,
      est_mort_ne: selectedAnimal.est_mort_ne,
      date_naissance: editDateNaissance || undefined,
      date_arrivee: editDateArrivee || selectedAnimal.date_arrivee,
      origine: editOrigine,
      est_gestante: selectedAnimal.est_gestante
    });

    if (gestationForm.estGestante && !gestationEligibility.eligible) {
      alert(gestationEligibility.reason || 'Gestation non autorisée pour cet animal.');
      return;
    }

    let gestationPatch: Partial<Animal> = {
      est_gestante: false,
      gestation_mode: undefined,
      date_saillie: undefined,
      id_belier_saillie: undefined,
      mois_gestation: undefined,
      jours_gestation_sup: undefined,
      date_constat_gestation: undefined,
      date_agnelage_prevue: undefined,
      origine_estimation_gestation: undefined,
      observations_gestation: undefined
    };
    if (editSexe === 'femelle' && gestationEligibility.eligible) {
      const built = buildAnimalGestationPatch(gestationForm);
      if (built.error) {
        alert(built.error);
        return;
      }
      gestationPatch = built.patch;
    }

    try {
      // Données à enregistrer (animals.id reste strictement immuable !)
      const otherUpdates: Omit<Partial<Animal>, 'id' | 'numero_boucle'> = {
        sexe: editSexe as 'male' | 'femelle',
        origine: editOrigine,
        race: editRace,
        poids_initial: nouveauPoids,
        date_arrivee: editDateArrivee,
        prix_achat: parseFloat(editPrixAchat) || undefined,
        provenance: editProvenance || undefined,
        gabarit: {
          hauteur: parseFloat(editHauteur) || 0,
          longueur: parseFloat(editLongueur) || 0,
        },
        signes: editSignes || undefined,
        brix_mere: parseFloat(editBrixMere) || undefined,
        id_mere: editIdMere || undefined,
        id_pere: editIdPere || undefined,
        date_naissance: editDateNaissance || undefined,
        statut: editStatut,
        ...gestationPatch
      };

      const { animal: updatedAnimal, assignedLotName } = await updateAnimalAndAssignLotAtomic(
        selectedAnimal.id,
        editId,
        otherUpdates,
        selectedTargetLotId
      );

      // Mise à jour de la liste locale et des lots disponibles
      const updatedList = animaux.map(a =>
        a.id === selectedAnimal.id ? updatedAnimal : a
      );
      setAnimaux(updatedList.filter(a => a.statut === 'stock'));
      setAvailableLots(await db.lots.toArray());
      setSelectedAnimal(null);
      if (assignedLotName) {
        alert(language === "ar" ? `تم تحديث البطاقة وإلحاق الحيوان بالمجموعة «${assignedLotName}».` : `Fiche mise à jour et animal affecté dans « ${assignedLotName} » !`);
      } else {
        alert(uiText("Fiche mise à jour avec succès !"));
      }
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "Erreur lors de la mise à jour.");
      // Rafraîchir la réserve au cas où l'animal aurait été déclaré décédé dans un autre onglet
      const stock = await db.animals.where('statut').equals('stock').toArray();
      setAnimaux(stock);
      setSelectedAnimal(null);
    }
  };

  if (loading) return <div className="p-4 text-center text-gray-500">{language === 'ar' ? 'جارٍ التحميل...' : 'Chargement du stock...'}</div>;

  return (
    <div className="bg-gray-50 min-h-screen pb-8 relative">
      <header className="bg-white border-b border-gray-200 p-4 pl-14 sticky top-0 z-10 space-y-2">
        <div>
          <h1 className="text-xl font-bold text-gray-800">{t('stock_title')}</h1>
          <p className="text-sm text-gray-500">
            {language === 'ar' ? `${animaux.length} رأس في قائمة الانتظار` : `${formatAnimalCount(animaux.length, 'fr')} en attente`}
          </p>
        </div>
        <input
          type="text"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder={t('stock_search_placeholder')}
          className="w-full border border-gray-200 bg-gray-50 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
        />
        <AnimalColorLegend />
      </header>

      {animaux.length === 0 ? (
        <div className="flex flex-col items-center justify-center pt-20 text-gray-400">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
          <p className="font-bold">{language === 'ar' ? 'لا يوجد أي حيوان في الاحتياطي' : 'Aucun animal en réserve'}</p>
        </div>
      ) : (
        <div className="p-4 space-y-3">
          {animaux
            .filter(a => {
              if (!searchQuery.trim()) return true;
              const q = searchQuery.toLowerCase();
              return (
                getAnimalDisplayTag(a).toLowerCase().includes(q) ||
                a.id.toLowerCase().includes(q) ||
                (a.race || '').toLowerCase().includes(q) ||
                (a.provenance || '').toLowerCase().includes(q)
              );
            })
            .map((a) => {
              const theme = getAnimalVisualTheme(a);
              return (
            <div key={a.id} onClick={() => openDetails(a)} className={`p-4 rounded-xl shadow-sm border border-gray-200 flex justify-between items-center cursor-pointer active:opacity-90 transition-colors ${theme.cardClass}`}>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="font-extrabold text-slate-800 text-sm">{getAnimalDisplayTag(a)}</span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-extrabold ${theme.badgeClass}`}>
                    {language === 'ar' ? theme.labelAr : theme.labelFr}
                  </span>
                  {theme.ageBadge && (
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${theme.ageBadge.badgeClass}`}>
                      {language === 'ar' ? theme.ageBadge.labelAr : theme.ageBadge.labelFr}
                    </span>
                  )}
                  {a.sexe === 'femelle' && a.est_gestante && (
                    <span className="text-[10px] bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded font-extrabold">
                      {uiText("Gestante (")}{getCurrentGestationMonths(a) ?? a.mois_gestation ?? 0} {uiText("mois)")}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-600">{a.race} • {a.poids_initial} {uiText("kg •")} {getAgeText(a.date_naissance, language)}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${a.origine === 'achat' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-800'}`}>
                    {a.origine === 'achat' ? uiText('Achat') : uiText('Né sur place')}
                  </span>
                </div>
              </div>
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
            </div>
              );
            })}
        </div>
      )}

      {/* PANNEAU D'ACTION (MODAL BOTTOM SHEET ENTIÈREMENT MODIFIABLE) */}
      {selectedAnimal && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          {/* Fond sombre */}
          <div className="absolute inset-0 bg-black/40" onClick={() => setSelectedAnimal(null)}></div>
          
          {/* Carte blanche du bas */}
          <div className="relative bg-white rounded-t-3xl p-5 space-y-4 shadow-2xl animate-slide-up max-h-[90vh] flex flex-col">
            <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto flex-shrink-0"></div>
            
            <h2 className="text-base font-extrabold text-gray-800 text-center flex-shrink-0">{uiText("Fiche de l'animal :")} {getAnimalDisplayTag(selectedAnimal)}</h2>
            
            <div className="overflow-y-auto space-y-4 pr-1 flex-1 pb-4">
              
              {/* Numéro de boucle & Sexe */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Numéro de boucle *")}</label>
                  <input type="text" value={editId} onChange={e => setEditId(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Sexe *")}</label>
                  <select value={editSexe} onChange={e => setEditSexe(e.target.value as 'male' | 'femelle' | '')} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]">
                    <option value="">{uiText("Non défini")}</option>
                    <option value="male">{uiText("Mâle")}</option>
                    <option value="femelle">{uiText("Femelle")}</option>
                  </select>
                </div>
              </div>

              {/* Race & Origine */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Race")}</label>
                  <input type="text" value={editRace} onChange={e => setEditRace(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Origine")}</label>
                  <select value={editOrigine} onChange={e => setEditOrigine(e.target.value as 'achat' | 'naissance')} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]">
                    <option value="achat">{uiText("Achat")}</option>
                    <option value="naissance">{uiText("Naissance")}</option>
                  </select>
                </div>
              </div>

              {/* Poids & Date d'arrivée conditionnel */}
              {editOrigine === 'achat' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Poids Initial (kg) *")}</label>
                    <input type="number" step="0.1" value={editPoids} onChange={e => setEditPoids(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-bold text-[#2C5E43] outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Date d'arrivée")}</label>
                    <input type="date" value={editDateArrivee} onChange={e => setEditDateArrivee(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Poids Initial (kg) *")}</label>
                    <input type="number" step="0.1" value={editPoids} onChange={e => setEditPoids(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-bold text-[#2C5E43] outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                  </div>
                </div>
              )}

              {/* Âge en mois & Date de Naissance conditionnel */}
              {editOrigine === 'achat' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Ou saisir l'Âge (en mois)")}</label>
                    <div className="flex items-center gap-2">
                      <input 
                        type="number" 
                        value={ageEnMois} 
                        onChange={(e) => {
                          setAgeEnMois(e.target.value);
                          setEditDateNaissance(calculerDateDepuisAge(e.target.value));
                        }} 
                        placeholder={uiText("Ex: 14")}
                        className="flex-1 border border-gray-300 rounded-lg p-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-[#2C5E43]" 
                      />
                      <span className="text-xs text-gray-500 font-bold">{uiText("mois")}</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Date de naissance")}</label>
                    <input type="date" value={editDateNaissance} onChange={e => {
                      setEditDateNaissance(e.target.value);
                      setAgeEnMois('');
                    }} className="w-full border border-gray-300 bg-white rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Date de naissance")}</label>
                    <input type="date" value={editDateNaissance} onChange={e => setEditDateNaissance(e.target.value)} className="w-full border border-gray-300 bg-white rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                  </div>
                </div>
              )}

              {/* Conditionnel: Achat ou Naissance */}
              {editOrigine === 'achat' ? (
                <div className="bg-green-50/50 p-3 rounded-xl border border-green-100">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-green-700 mb-1">{uiText("Prix (DZD)")}</label>
                      <input type="number" value={editPrixAchat} onChange={e => setEditPrixAchat(e.target.value)} className="w-full border border-gray-300 bg-white rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-green-700 mb-1">{uiText("Provenance")}</label>
                      <input type="text" value={editProvenance} onChange={e => setEditProvenance(e.target.value)} className="w-full border border-gray-300 bg-white rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 bg-yellow-50/50 p-3 rounded-xl border border-yellow-100">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-yellow-800 mb-1">{uiText("Mère (ID)")}</label>
                      <input type="text" value={editIdMere} onChange={e => setEditIdMere(e.target.value)} className="w-full border border-gray-300 bg-white rounded-lg p-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-yellow-800 mb-1">{uiText("Père (ID)")}</label>
                      <input type="text" value={editIdPere} onChange={e => setEditIdPere(e.target.value)} className="w-full border border-gray-300 bg-white rounded-lg p-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-yellow-800 mb-1">{uiText("Brix Mère")}</label>
                      <input type="number" step="0.1" value={editBrixMere} onChange={e => setEditBrixMere(e.target.value)} className="w-full border border-gray-300 bg-white rounded-lg p-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                    </div>
                  </div>
                </div>
              )}

              {/* Gabarit & Statut */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-1">{uiText("Hauteur (cm)")}</label>
                  <input type="number" value={editHauteur} onChange={e => setEditHauteur(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-1">{uiText("Longueur (cm)")}</label>
                  <input type="number" value={editLongueur} onChange={e => setEditLongueur(e.target.value)} className="w-full border border-gray-300 rounded-lg p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-1">{uiText("Affectation")}</label>
                  <select
                    disabled={selectedAnimal.etat_sante === "quarantaine"}
                    value={editStatut}
                    onChange={e => {
                      setEditStatut(e.target.value as any);
                      setSelectedTargetLotId('auto');
                    }}
                    className="w-full border border-gray-300 rounded-lg p-2.5 text-xs font-bold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  >
                    <option value="stock">{uiText("Réserve (Stock)")}</option>
                    <option value="engraissement">{uiText("Engraissement")}</option>
                    <option value="reproduction">{uiText("Reproduction")}</option>
                    <option value="revente">{uiText("Revente")}</option>
                  </select>
                </div>
              </div>

              {selectedAnimal.etat_sante !== 'quarantaine' && (editStatut === 'reproduction' || editStatut === 'engraissement') && (
                <div className="bg-green-50 border border-green-200 rounded-xl p-2.5 space-y-1">
                  <label className="block text-[11px] font-bold text-[#2C5E43]">
                    {uiText("Lot de destination (")}{editStatut === 'reproduction' ? 'Reproduction' : 'Engraissement'}) :
                  </label>
                  <select
                    value={selectedTargetLotId}
                    onChange={e =>
                      setSelectedTargetLotId(e.target.value === 'auto' ? 'auto' : Number(e.target.value))
                    }
                    className="w-full border border-green-300 bg-white rounded-lg p-2 text-xs font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  >
                    <option value="auto">
                      {availableLots.some(l => l.type === editStatut)
                        ? `Automatique (${availableLots.find(l => l.type === editStatut)!.nom})`
                        : `Créer automatiquement « ${editStatut === 'reproduction' ? 'Lot Reproduction' : 'Lot Engraissement'} »`}
                    </option>
                    {availableLots
                      .filter(l => l.type === editStatut && l.id !== undefined)
                      .map(l => (
                        <option key={l.id} value={l.id}>
                          {l.nom} ({l.effectif_N} {uiText("têtes)")}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Signes Particuliers */}
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">{uiText("Signes Particuliers")}</label>
                <textarea value={editSignes} onChange={e => setEditSignes(e.target.value)} rows={2} className="w-full border border-gray-300 rounded-lg p-2 text-sm font-medium outline-none focus:ring-2 focus:ring-[#2C5E43]" placeholder={uiText("Signes distinctifs, santé, observations...")} />
              </div>

              {/* Suivi Gestation 147j — 3 modes (masqué et bloqué pour mâles, immatures et décédés) */}
              {(() => {
                const elig = evaluateGestationEligibility({
                  sexe: (editSexe || selectedAnimal.sexe) as 'male' | 'femelle',
                  statut: editStatut,
                  est_mort_ne: selectedAnimal.est_mort_ne,
                  date_naissance: editDateNaissance || undefined,
                  date_arrivee: editDateArrivee || selectedAnimal.date_arrivee,
                  origine: editOrigine,
                  est_gestante: selectedAnimal.est_gestante
                });
                if (elig.eligible) {
                  return <GestationSection value={gestationForm} onChange={setGestationForm} compact />;
                }
                if (elig.legacyInconsistencyWarning) {
                  return (
                    <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-2.5 text-xs font-bold">
                      ⚠️ {elig.legacyInconsistencyWarning}
                    </div>
                  );
                }
                return null;
              })()}

              {/* Remarques & Photos pour le Vétérinaire */}
              <AnimalObservationsSection animalId={selectedAnimal.id} />

            </div>

            {/* Boutons d'action */}
            <div className="space-y-2 pt-1 flex-shrink-0">
              <button onClick={handleUpdate} className="w-full bg-[#2C5E43] text-white font-bold py-3 rounded-xl hover:bg-[#245035] transition-colors flex items-center justify-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                {uiText("Valider les modifications")}
              </button>
              
              <button 
                onClick={handleDeclareDeath}
                className="w-full bg-slate-200 text-slate-800 font-bold py-3 rounded-xl hover:bg-slate-300 transition-colors flex items-center justify-center gap-2 text-sm"
              >
                {uiText("Déclarer le décès (retirer du cheptel vivant)")}
              </button>

              <button 
                onClick={handleDelete}
                className="w-full bg-red-50 text-red-600 font-bold py-3 rounded-xl hover:bg-red-100 transition-colors flex items-center justify-center gap-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                {uiText("Supprimer définitivement")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
