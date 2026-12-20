import { uiText } from '../utils/uiText';
import { setHealth } from '../quarantine';
import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  HeartPulse,
  Syringe,
  ShieldCheck,
  AlertTriangle,
  Stethoscope,
  Plus,
  Calendar,
  Trash2,
  Check,
  FileText,
  Clock,
  Scale,
  X,
  CheckCircle2
} from 'lucide-react';
import {
  db,
  type Animal,
  type HealthRecord,
  type HealthStatus,
  type HealthActionType
} from '../db';
import { useLanguage } from '../context/LanguageContext';
import { AnimalObservationsSection } from './AnimalObservationsSection';
import { computeExpectedLambingDate, getCurrentGestationMonths, getDaysUntilLambing } from '../utils/gestation';
import { declareAnimalDeceased } from '../utils/animalLifecycle';
import { getAnimalDisplayTag } from '../utils/earTag';

interface SheepHealthPageProps {
  animal: Animal;
  onBack: () => void;
  onAnimalUpdated: (updated: Animal) => void;
}

const getAgeLabel = (dateString: string | undefined, language: string): string => {
  if (!dateString) return language === 'ar' ? 'العمر غير محدد' : 'Âge N/C';
  const birth = new Date(dateString);
  if (isNaN(birth.getTime())) return language === 'ar' ? 'العمر غير محدد' : 'Âge N/C';
  const now = new Date();
  const months = Math.max(0, Math.floor((now.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24 * 30.44)));
  if (months < 12) return language === 'ar' ? `${months} شهر` : `${months} mois`;
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (language === 'ar') return `${years} سنة${rem > 0 ? ` و${rem}ش` : ''}`;
  return `${years} an${years > 1 ? 's' : ''}${rem > 0 ? ` ${rem}m` : ''}`;
};

// Addition déterministe de jours sur une date YYYY-MM-DD (sans dérive de fuseau horaire)
const addDaysToIsoDate = (isoDate: string, days: number): string => {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return '';
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getLocalTodayYmd = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const QUICK_DELAYS = [7, 15, 20, 30, 180];

export const SheepHealthPage: React.FC<SheepHealthPageProps> = ({
  animal,
  onBack,
  onAnimalUpdated
}) => {
  const { t, language, isRtl } = useLanguage();
  const isAr = language === 'ar';

  const [status, setStatus] = useState<HealthStatus>(animal.etat_sante || 'sain');
  const [notes, setNotes] = useState<string>(animal.notes_sante || '');
  const [notesSaved, setNotesSaved] = useState(false);
  const [estGestante, setEstGestante] = useState<boolean>(Boolean(animal.est_gestante));
  const [moisGestation, setMoisGestation] = useState<string>(() => {
    const m = getCurrentGestationMonths(animal);
    return m !== null ? String(m) : '';
  });
  const [gestationSaved, setGestationSaved] = useState(false);
  const [showDeathModal, setShowDeathModal] = useState(false);
  const [deathDate, setDeathDate] = useState(() => getLocalTodayYmd());
  const [deathCause, setDeathCause] = useState('');
  const [deathError, setDeathError] = useState<string | null>(null);
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [latestWeight, setLatestWeight] = useState<number>(animal.poids_initial);
  const [loading, setLoading] = useState(true);

  // Add record modal state
  const [showAddForm, setShowAddForm] = useState(false);
  const [closingReminderId, setClosingReminderId] = useState<number | null>(null);
  const [actionType, setActionType] = useState<HealthActionType>('vaccin');
  const [dateIntervention, setDateIntervention] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [produit, setProduit] = useState('');
  const [dosage, setDosage] = useState('');
  const [symptomes, setSymptomes] = useState('');
  const [delaiRappelJours, setDelaiRappelJours] = useState('');
  const [dateRappel, setDateRappel] = useState('');
  const [veterinaire, setVeterinaire] = useState('');
  const [coutDzd, setCoutDzd] = useState('');
  const [recordNotes, setRecordNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [recs, pesees] = await Promise.all([
        db.health_records.where('animal_id').equals(animal.id).toArray(),
        db.pesees.where('animal_id').equals(animal.id).toArray()
      ]);

      recs.sort((a, b) => b.date_intervention.localeCompare(a.date_intervention));
      setRecords(recs);

      if (pesees.length > 0) {
        pesees.sort((a, b) => b.date_pesee.localeCompare(a.date_pesee));
        setLatestWeight(pesees[0].poids);
      } else {
        setLatestWeight(animal.poids_initial);
      }
    } finally {
      setLoading(false);
    }
  }, [animal.id, animal.poids_initial]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleStatusChange = async (newStatus: HealthStatus) => {
    if (newStatus === status) return;
    const release = status === 'quarantaine';
    if (release && !window.confirm(isAr ? 'رفع الحجر وإعادة الحيوان إلى تغذية مجموعته الآن؟' :
      'Lever la quarantaine maintenant ? La ration du lot d’origine reprendra si l’animal y est encore inscrit. Vérifiez le repas en cours.')) return;
    try {
      await setHealth(animal.id, newStatus, release);
      const fresh = await db.animals.get(animal.id);
      if (fresh) {
        setStatus(newStatus);
        onAnimalUpdated(fresh);
      }
    } catch (e) { alert(e instanceof Error ? e.message : 'Erreur'); }
  };

  const handleSaveNotes = async () => {
    await db.animals.update(animal.id, { notes_sante: notes });
    onAnimalUpdated({ ...animal, etat_sante: status, notes_sante: notes });
    setNotesSaved(true);
    setTimeout(() => setNotesSaved(false), 2000);
  };

  const handleSaveGestation = async () => {
    if (!estGestante) {
      await db.animals.update(animal.id, {
        est_gestante: false,
        mois_gestation: undefined,
        date_constat_gestation: undefined,
        date_agnelage_prevue: undefined
      });
      onAnimalUpdated({
        ...animal,
        est_gestante: false,
        mois_gestation: undefined,
        date_constat_gestation: undefined,
        date_agnelage_prevue: undefined
      });
    } else {
      const m = parseFloat(moisGestation);
      if (isNaN(m) || m < 0 || m > 6) {
        alert(uiText('Veuillez saisir un nombre de mois de gestation entre 0 et 6.'));
        return;
      }
      const today = new Date().toISOString().split('T')[0];
      const expected = computeExpectedLambingDate(m, today);
      await db.animals.update(animal.id, {
        est_gestante: true,
        mois_gestation: m,
        date_constat_gestation: today,
        date_agnelage_prevue: expected
      });
      onAnimalUpdated({
        ...animal,
        est_gestante: true,
        mois_gestation: m,
        date_constat_gestation: today,
        date_agnelage_prevue: expected
      });
    }
    setGestationSaved(true);
    setTimeout(() => setGestationSaved(false), 2000);
  };

  const handleConfirmDeath = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeathError(null);
    const now = new Date();
    const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const d = deathDate || localToday;
    if (d > localToday) {
      setDeathError('La date du décès ne peut pas être dans le futur.');
      return;
    }
    try {
      await declareAnimalDeceased(animal.id, d, deathCause);
    } catch (err: any) {
      setDeathError(err?.message || 'Date de décès invalide.');
      return;
    }
    onAnimalUpdated({
      ...animal,
      statut: 'decede',
      date_deces: d,
      cause_deces: deathCause.trim() || undefined,
      est_gestante: false,
      mois_gestation: undefined,
      date_constat_gestation: undefined,
      date_agnelage_prevue: undefined
    });
    setShowDeathModal(false);
    await loadData();
  };

  const openBlankForm = () => {
    setClosingReminderId(null);
    setActionType('vaccin');
    setDateIntervention(new Date().toISOString().split('T')[0]);
    setProduit('');
    setDosage('');
    setSymptomes('');
    setDelaiRappelJours('');
    setDateRappel('');
    setVeterinaire('');
    setCoutDzd('');
    setRecordNotes('');
    setFormError(null);
    setShowAddForm(true);
  };

  const openFollowUpForm = (rec: HealthRecord) => {
    setClosingReminderId(rec.id ?? null);
    setActionType(rec.type);
    setDateIntervention(new Date().toISOString().split('T')[0]);
    setProduit(rec.produit);
    setDosage(rec.dosage || '');
    setSymptomes('');
    setDelaiRappelJours('');
    setDateRappel('');
    setVeterinaire(rec.veterinaire || '');
    setCoutDzd('');
    setRecordNotes('');
    setFormError(null);
    setShowAddForm(true);
  };

  const handleDateInterventionChange = (newDate: string) => {
    setDateIntervention(newDate);
    setFormError(null);
    const daysNum = parseInt(delaiRappelJours, 10);
    if (!isNaN(daysNum) && daysNum > 0 && newDate) {
      setDateRappel(addDaysToIsoDate(newDate, daysNum));
    }
  };

  const handleDelayChange = (val: string) => {
    setDelaiRappelJours(val);
    setFormError(null);
    const daysNum = parseInt(val, 10);
    if (!isNaN(daysNum) && daysNum > 0 && dateIntervention) {
      setDateRappel(addDaysToIsoDate(dateIntervention, daysNum));
    } else if (!val.trim()) {
      setDateRappel('');
    }
  };

  const handleDateRappelChange = (newDue: string) => {
    setDateRappel(newDue);
    setFormError(null);
    if (!newDue) {
      setDelaiRappelJours('');
      return;
    }
    if (dateIntervention) {
      const start = new Date(`${dateIntervention}T00:00:00Z`).getTime();
      const end = new Date(`${newDue}T00:00:00Z`).getTime();
      const diff = Math.round((end - start) / (1000 * 60 * 60 * 24));
      setDelaiRappelJours(diff > 0 ? String(diff) : '');
    }
  };

  const handleCloseReminderManually = async (recId?: number) => {
    if (!recId) return;
    await db.health_records.update(recId, {
      rappel_clos: true,
      rappel_clos_date: new Date().toISOString().split('T')[0]
    });
    await loadData();
  };

  const handleReopenReminder = async (recId?: number) => {
    if (!recId) return;
    await db.health_records.update(recId, {
      rappel_clos: false,
      rappel_clos_date: undefined
    });
    await loadData();
  };

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanProduit = produit.trim();
    if (!cleanProduit) return;

    const cleanDate = dateIntervention || new Date().toISOString().split('T')[0];

    // Validation stricte : le délai doit être > 0 s'il est renseigné
    if (delaiRappelJours.trim()) {
      const dNum = parseInt(delaiRappelJours, 10);
      if (isNaN(dNum) || dNum <= 0) {
        setFormError(
          isAr
            ? 'يجب أن يكون عدد أيام التذكير أكبر من 0.'
            : 'Le délai de rappel doit être supérieur à 0 jour.'
        );
        return;
      }
    }

    // Validation stricte : la date de rappel doit être strictement postérieure à la date d'intervention
    if (dateRappel && dateRappel <= cleanDate) {
      setFormError(
        isAr
          ? 'يجب أن يكون تاريخ التذكير بعد تاريخ التدخل.'
          : "La date de rappel doit être postérieure à la date d'intervention."
      );
      return;
    }

    // Validation stricte : dans le parcours « Enregistrer le rappel »,
    // la date du rappel effectué ne peut pas précéder la première injection
    let targetReminder: HealthRecord | undefined;
    if (closingReminderId !== null) {
      targetReminder = await db.health_records.get(closingReminderId);
      if (targetReminder && cleanDate < targetReminder.date_intervention) {
        setFormError(
          isAr
            ? 'لا يمكن أن يسبق تاريخ الجرعة الثانية تاريخ الحقنة الأولى.'
            : 'La date du rappel effectué ne peut pas précéder la première injection.'
        );
        return;
      }
    }

    const newRecord: HealthRecord = {
      animal_id: animal.id,
      date_intervention: cleanDate,
      type: actionType,
      produit: cleanProduit,
      dosage: dosage.trim() || undefined,
      symptomes: symptomes.trim() || undefined,
      date_rappel: dateRappel || undefined,
      delai_rappel_jours: delaiRappelJours ? parseInt(delaiRappelJours, 10) : undefined,
      rappel_clos: false,
      veterinaire: veterinaire.trim() || undefined,
      cout_dzd: coutDzd ? parseFloat(coutDzd) : undefined,
      notes: recordNotes.trim() || undefined
    };

    const createdId = await db.health_records.add(newRecord);

    // Clôture automatique réservée uniquement au bouton « Enregistrer le rappel »,
    // avec vérification stricte du type de soin, du produit et de la date.
    // L'ajout classique enregistre simplement le soin sans solder aucun rappel.
    if (
      targetReminder &&
      targetReminder.id &&
      targetReminder.id !== createdId &&
      targetReminder.animal_id === animal.id &&
      targetReminder.date_rappel &&
      !targetReminder.rappel_clos &&
      targetReminder.type === actionType &&
      targetReminder.produit.trim().toLowerCase() === cleanProduit.toLowerCase() &&
      cleanDate >= targetReminder.date_intervention
    ) {
      await db.health_records.update(targetReminder.id, {
        rappel_clos: true,
        rappel_clos_date: cleanDate
      });
    }

    setClosingReminderId(null);
    setShowAddForm(false);
    await loadData();
  };

  const handleDeleteRecord = async (id?: number) => {
    if (!id) return;
    if (!window.confirm(t('vet_delete_confirm'))) return;
    await db.health_records.delete(id);
    await loadData();
  };

  const statusOptions: {
    value: HealthStatus;
    label: string;
    activeClass: string;
    icon: React.ReactNode;
  }[] = [
    {
      value: 'sain',
      label: t('vet_status_sain'),
      activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-md',
      icon: <ShieldCheck className="w-4 h-4" />
    },
    {
      value: 'en_traitement',
      label: t('vet_status_en_traitement'),
      activeClass: 'bg-amber-500 text-white border-amber-500 shadow-md',
      icon: <Stethoscope className="w-4 h-4" />
    },
    {
      value: 'malade',
      label: t('vet_status_malade'),
      activeClass: 'bg-red-600 text-white border-red-600 shadow-md',
      icon: <AlertTriangle className="w-4 h-4" />
    },
    {
      value: 'quarantaine',
      label: t('vet_status_quarantaine'),
      activeClass: 'bg-purple-600 text-white border-purple-600 shadow-md',
      icon: <HeartPulse className="w-4 h-4" />
    }
  ];

  const getTypeLabel = (type: HealthActionType) => {
    switch (type) {
      case 'vaccin':
        return t('vet_type_vaccin');
      case 'deparasitage':
        return t('vet_type_deparasitage');
      case 'soin':
        return t('vet_type_soin');
      case 'consultation':
        return t('vet_type_consultation');
      default:
        return t('vet_type_autre');
    }
  };

  const getTypeBadgeStyle = (type: HealthActionType) => {
    switch (type) {
      case 'vaccin':
        return 'bg-emerald-100 text-emerald-800';
      case 'deparasitage':
        return 'bg-blue-100 text-blue-800';
      case 'soin':
        return 'bg-amber-100 text-amber-800';
      case 'consultation':
        return 'bg-purple-100 text-purple-800';
      default:
        return 'bg-slate-100 text-slate-700';
    }
  };

  const todayStr = getLocalTodayYmd();
  // Uniquement les rappels ouverts (non soldés)
  const upcomingReminders = records
    .filter(r => r.date_rappel && !r.rappel_clos)
    .sort((a, b) => (a.date_rappel || '').localeCompare(b.date_rappel || ''));

  const minReminderDate = dateIntervention ? addDaysToIsoDate(dateIntervention, 1) : '';

  return (
    <div className="bg-gray-50 min-h-screen pb-24">
      {/* Header */}
      <header className="bg-[#2C5E43] text-white p-4 pt-5 sticky top-0 z-20 shadow-md">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="bg-white/20 hover:bg-white/30 p-2 rounded-full transition-colors active:scale-95"
            aria-label={t('back')}
          >
            <ArrowLeft
              className="w-5 h-5"
              style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }}
            />
          </button>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-green-100 font-bold">
              {t('vet_sheet_title')}
            </p>
            <h1 className="text-lg font-extrabold truncate">{getAnimalDisplayTag(animal)}</h1>
          </div>
          <span
            className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${
              status === 'sain'
                ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                : status === 'malade'
                ? 'bg-red-500 text-white'
                : status === 'en_traitement'
                ? 'bg-amber-400 text-slate-900'
                : 'bg-purple-500 text-white'
            }`}
          >
            {statusOptions.find(s => s.value === status)?.label}
          </span>
        </div>

        {/* Quick Sheep Identity Strip */}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-green-50">
          <span className="bg-white/15 px-2.5 py-1 rounded-lg font-semibold">
            {animal.race || 'Race N/C'}
          </span>
          <span className="bg-white/15 px-2.5 py-1 rounded-lg font-semibold">
            {animal.sexe === 'male'
              ? isAr ? 'ذكر' : 'Mâle'
              : isAr ? 'أنثى' : 'Femelle'}
          </span>
          <span className="bg-white/15 px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1">
            <Scale className="w-3.5 h-3.5" />
            {latestWeight} {uiText("kg")}
          </span>
          <span className="bg-white/15 px-2.5 py-1 rounded-lg font-semibold">
            {getAgeLabel(animal.date_naissance, language)}
          </span>
        </div>
      </header>

      <div className="p-4 space-y-4">
        {animal.statut === 'decede' && (
          <section className="bg-slate-800 text-white rounded-2xl p-4 space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
              {uiText("Animal déclaré décédé")}
            </p>
            <p className="text-sm font-bold">
              {uiText("Date du décès :")} {animal.date_deces || 'Non précisée'}
            </p>
            {animal.cause_deces && (
              <p className="text-xs text-slate-300">{uiText("Cause :")} {animal.cause_deces}</p>
            )}
            <p className="text-[11px] text-slate-400 pt-1">
              {uiText("Exclu du cheptel vivant, des lots actifs et de tous les rappels.")}
            </p>
          </section>
        )}

        {/* 1. Current Health Status Selector */}
        <section className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <HeartPulse className="w-4 h-4 text-[#2C5E43]" />
            {t('vet_current_status')}
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            {status === 'quarantaine' && <p className="col-span-2 text-amber-800">{isAr ? 'لرفع الحجر اختر الحالة الجديدة ثم أكّد' : 'Pour lever la quarantaine, choisir le nouvel état puis confirmer.'}</p>}
            {animal.historique_quarantaine?.slice(-1).map(h => <p key={h.date} className="col-span-2 text-xs">
              {h.action === 'levee' ? 'Levée de quarantaine' : 'Mise en quarantaine'} · {new Date(h.date).toLocaleString()}
            </p>)}
            {statusOptions.map(opt => {
              const isSelected = status === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleStatusChange(opt.value)}
                  className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl border text-xs font-bold transition-all active:scale-95 ${
                    isSelected
                      ? opt.activeClass
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 1b. Suivi Gestation (Brebis uniquement, 6 mois) */}
        {animal.sexe === 'femelle' && (
          <section className="bg-pink-50/70 border border-pink-200 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={estGestante}
                  onChange={e => setEstGestante(e.target.checked)}
                  className="w-4 h-4 text-[#2C5E43] rounded"
                />
                <span className="text-xs font-extrabold uppercase tracking-wider text-pink-900">
                  {uiText("Brebis gestante")}
                </span>
              </label>
              <button
                type="button"
                onClick={handleSaveGestation}
                className="text-xs font-bold px-3 py-1.5 rounded-lg bg-[#2C5E43] text-white hover:bg-[#245035] active:scale-95 transition-all flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                {gestationSaved ? 'Enregistré' : 'Enregistrer'}
              </button>
            </div>

            {estGestante && (
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <label className="text-xs font-bold text-pink-900 flex-shrink-0">
                    {uiText("Mois de gestation (0–6) :")}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="6"
                    value={moisGestation}
                    onChange={e => setMoisGestation(e.target.value)}
                    placeholder={uiText("Ex: 3")}
                    className="w-24 border border-pink-300 bg-white rounded-xl p-2 text-center text-sm font-extrabold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                  <span className="text-xs font-semibold text-pink-800">{uiText("/ 6 mois")}</span>
                </div>
                {moisGestation !== '' && !isNaN(parseFloat(moisGestation)) && parseFloat(moisGestation) >= 0 && parseFloat(moisGestation) <= 6 && (
                  (() => {
                    const dueIso = computeExpectedLambingDate(parseFloat(moisGestation));
                    const daysLeft = getDaysUntilLambing(dueIso);
                    return (
                      <p className="text-xs font-semibold text-pink-900 bg-white/80 border border-pink-100 rounded-xl px-3 py-2">
                        {uiText("📅 Agnelage prévu :")}{' '}
                        <strong>{new Date(`${dueIso}T00:00:00`).toLocaleDateString('fr-FR')}</strong>
                        {daysLeft !== null && (
                          <span className="ml-1 text-pink-700">
                            ({daysLeft > 0 ? `dans ${daysLeft} j` : daysLeft === 0 ? "aujourd'hui" : `retard ${Math.abs(daysLeft)} j`})
                          </span>
                        )}
                      </p>
                    );
                  })()
                )}
              </div>
            )}
          </section>
        )}

        {/* 2. Upcoming OPEN Reminders for this sheep */}
        {upcomingReminders.length > 0 && (
          <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-800 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              {t('vet_upcoming_reminders')}
            </h2>
            <div className="space-y-2">
              {upcomingReminders.map(r => {
                const isOverdue = (r.date_rappel || '') < todayStr;
                return (
                  <div
                    key={r.id}
                    className={`p-3 rounded-xl text-xs border space-y-2 ${
                      isOverdue
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : 'bg-white border-amber-100 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm">{r.produit}</p>
                        <p className="text-[11px] opacity-75">
                          {getTypeLabel(r.type)}
                          {r.delai_rappel_jours ? ` • J+${r.delai_rappel_jours}` : ''}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-bold px-2 py-1 rounded-lg text-[11px] ${
                          isOverdue
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {r.date_rappel}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => openFollowUpForm(r)}
                        className="flex-1 bg-[#2C5E43] text-white font-bold py-2 px-3 rounded-lg text-[11px] hover:bg-[#245035] transition-colors"
                      >
                        {isAr ? 'تسجيل الجرعة الثانية' : 'Enregistrer le rappel'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCloseReminderManually(r.id)}
                        className="bg-white border border-slate-200 text-slate-600 font-bold py-2 px-3 rounded-lg text-[11px] hover:bg-slate-50 transition-colors flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isAr ? 'تم' : 'Solder'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 3. Permanent Clinical Notes */}
        <section className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#2C5E43]" />
              {t('vet_clinical_notes')}
            </h2>
            <button
              type="button"
              onClick={handleSaveNotes}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-[#2C5E43] text-white hover:bg-[#245035] active:scale-95 transition-all flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              {notesSaved ? t('vet_notes_saved') : t('vet_save_notes')}
            </button>
          </div>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            rows={2}
            placeholder={t('vet_clinical_notes_placeholder')}
            className="w-full border border-slate-200 rounded-xl p-3 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-[#2C5E43] bg-slate-50/50"
          />
        </section>

        {/* 3b. Remarques & Photos pour la visite du vétérinaire */}
        <AnimalObservationsSection animalId={animal.id} />

        {/* 4. Add Treatment Button */}
        <button
          type="button"
          onClick={openBlankForm}
          className="w-full bg-[#2C5E43] hover:bg-[#245035] text-white font-bold py-3.5 px-4 rounded-2xl shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 text-sm"
        >
          <Plus className="w-5 h-5" />
          {t('vet_add_record')}
        </button>

        {/* 5. Medical History Timeline */}
        <section className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#2C5E43]" />
              {t('vet_history_title')}
            </h2>
            <span className="text-xs font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
              {records.length}
            </span>
          </div>

          {loading ? (
            <p className="text-center text-xs text-slate-400 py-6">...</p>
          ) : records.length === 0 ? (
            <div className="text-center py-8 text-slate-400 space-y-2">
              <Syringe className="w-10 h-10 mx-auto opacity-40" />
              <p className="text-xs font-medium">{t('vet_no_records')}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {records.map(rec => (
                <div
                  key={rec.id}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${getTypeBadgeStyle(
                          rec.type
                        )}`}
                      >
                        {getTypeLabel(rec.type)}
                      </span>
                      <span className="text-xs font-mono text-slate-400">
                        {rec.date_intervention}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteRecord(rec.id)}
                      className="text-slate-400 hover:text-red-600 p-1 rounded-lg transition-colors"
                      aria-label={uiText("Supprimer")}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div>
                    <p className="font-bold text-sm text-slate-800">{rec.produit}</p>
                    {rec.dosage && (
                      <p className="text-xs text-slate-600 mt-0.5">
                        {t('vet_field_dosage')}: <span className="font-semibold">{rec.dosage}</span>
                      </p>
                    )}
                    {rec.symptomes && (
                      <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-2.5 py-1.5 mt-1.5">
                        {rec.symptomes}
                      </p>
                    )}
                    {rec.notes && (
                      <p className="text-xs text-slate-500 mt-1 italic">{rec.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-500">
                    {rec.date_rappel && rec.rappel_clos ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          {isAr ? 'تم التذكير' : 'Rappel effectué'}
                          {rec.rappel_clos_date ? ` (${rec.rappel_clos_date})` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleReopenReminder(rec.id)}
                          className="text-[10px] font-bold text-amber-700 hover:text-amber-900 underline"
                        >
                          {isAr ? 'إعادة فتح' : 'Rouvrir'}
                        </button>
                      </span>
                    ) : rec.date_rappel ? (
                      <span className="bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-md">
                        {t('vet_reminder_label')}: {rec.date_rappel}
                        {rec.delai_rappel_jours ? ` (J+${rec.delai_rappel_jours})` : ''}
                      </span>
                    ) : null}
                    {rec.veterinaire && (
                      <span className="bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                        {uiText("Dr.")} {rec.veterinaire}
                      </span>
                    )}
                    {rec.cout_dzd !== undefined && rec.cout_dzd > 0 && (
                      <span className="bg-white border border-slate-200 px-2 py-0.5 rounded-md font-semibold">
                        {rec.cout_dzd} {uiText("DZD")}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 6. Déclaration de décès */}
        {animal.statut !== 'decede' && (
          <button
            type="button"
            onClick={() => setShowDeathModal(true)}
            className="w-full bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold py-3 px-4 rounded-2xl text-xs transition-colors"
          >
            {uiText("Déclarer le décès de cet animal")}
          </button>
        )}
      </div>

      {/* Modal Déclarer un décès */}
      {showDeathModal && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowDeathModal(false)} />
          <form
            onSubmit={handleConfirmDeath}
            className="relative bg-white rounded-t-3xl p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-extrabold text-slate-800 text-center">
              {uiText("Déclarer le décès —")} {getAnimalDisplayTag(animal)}
            </h3>
            <p className="text-xs text-slate-500 text-center">
              {uiText("L'animal sera retiré du cheptel vivant, de son lot et tous ses rappels (P30/P90, vétérinaire, gestation) seront clôturés.")}
            </p>
            {deathError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-xl">
                {deathError}
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">{uiText("Date du décès *")}</label>
              <input
                type="date"
                required
                max={todayStr}
                value={deathDate}
                onChange={e => {
                  setDeathDate(e.target.value);
                  setDeathError(null);
                }}
                className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">{uiText("Cause / Remarque (optionnel)")}</label>
              <input
                type="text"
                value={deathCause}
                onChange={e => setDeathCause(e.target.value)}
                placeholder={uiText("Ex: Mortalité néonatale, entérotoxémie...")}
                className="w-full border border-slate-300 rounded-xl p-2.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowDeathModal(false)}
                className="py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm"
              >
                {uiText("Annuler")}
              </button>
              <button
                type="submit"
                className="py-3 rounded-xl bg-slate-800 text-white font-bold text-sm hover:bg-black"
              >
                {uiText("Confirmer le décès")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Health Record Bottom Sheet Modal */}
      {showAddForm && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setShowAddForm(false)}
          />
          <form
            onSubmit={handleAddRecord}
            className="relative bg-white rounded-t-3xl p-5 shadow-2xl max-h-[90vh] flex flex-col space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-extrabold text-slate-800 flex items-center gap-2">
                <Syringe className="w-5 h-5 text-[#2C5E43]" />
                {closingReminderId
                  ? isAr ? 'تسجيل الجرعة / التذكير' : 'Enregistrer le rappel'
                  : t('vet_add_record')}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-xl">
                {formError}
              </div>
            )}

            <div className="overflow-y-auto space-y-3 pr-1 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {t('vet_field_type')}
                  </label>
                  <select
                    value={actionType}
                    onChange={e => setActionType(e.target.value as HealthActionType)}
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold bg-white outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  >
                    <option value="vaccin">{t('vet_type_vaccin')}</option>
                    <option value="deparasitage">{t('vet_type_deparasitage')}</option>
                    <option value="soin">{t('vet_type_soin')}</option>
                    <option value="consultation">{t('vet_type_consultation')}</option>
                    <option value="autre">{t('vet_type_autre')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {t('vet_field_date')}
                  </label>
                  <input
                    type="date"
                    required
                    value={dateIntervention}
                    onChange={e => handleDateInterventionChange(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('vet_field_product')}
                </label>
                <input
                  type="text"
                  required
                  value={produit}
                  onChange={e => setProduit(e.target.value)}
                  placeholder={t('vet_field_product_ph')}
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('vet_field_dosage')}
                </label>
                <input
                  type="text"
                  value={dosage}
                  onChange={e => setDosage(e.target.value)}
                  placeholder={t('vet_field_dosage_ph')}
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>

              {/* Bloc Délai prescrit (J+N) + Date de rappel auto-calculée */}
              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-amber-900 mb-1">
                      {isAr ? 'مهلة التذكير (أيام)' : 'Délai de rappel (jours)'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={delaiRappelJours}
                      onChange={e => handleDelayChange(e.target.value)}
                      placeholder={uiText("Ex: 20")}
                      className="w-full border border-amber-300 bg-white rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-amber-900 mb-1">
                      {t('vet_field_reminder')}
                    </label>
                    <input
                      type="date"
                      min={minReminderDate}
                      value={dateRappel}
                      onChange={e => handleDateRappelChange(e.target.value)}
                      className="w-full border border-amber-300 bg-white rounded-xl p-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#2C5E43]"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_DELAYS.map(d => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleDelayChange(String(d))}
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors ${
                        delaiRappelJours === String(d)
                          ? 'bg-[#2C5E43] text-white border-[#2C5E43]'
                          : 'bg-white text-amber-900 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      J+{d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('vet_field_symptoms')}
                </label>
                <input
                  type="text"
                  value={symptomes}
                  onChange={e => setSymptomes(e.target.value)}
                  placeholder={t('vet_field_symptoms_ph')}
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {t('vet_field_vet')}
                  </label>
                  <input
                    type="text"
                    value={veterinaire}
                    onChange={e => setVeterinaire(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {t('vet_field_cost')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={coutDzd}
                    onChange={e => setCoutDzd(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('vet_field_notes')}
                </label>
                <textarea
                  rows={2}
                  value={recordNotes}
                  onChange={e => setRecordNotes(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="py-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm"
              >
                {t('vet_cancel')}
              </button>
              <button
                type="submit"
                className="py-3 rounded-xl bg-[#2C5E43] text-white font-bold text-sm hover:bg-[#245035]"
              >
                {t('vet_save_record')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
