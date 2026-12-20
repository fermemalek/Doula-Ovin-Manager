import { uiText } from '../utils/uiText';
// src/components/DeathRectificationModal.tsx
import React, { useState, useEffect } from 'react';
import { db, type Animal, type DeathCauseStatus, type DeathRecord, type DeathRectificationLog } from '../db';
import { getAnimalDisplayTag } from '../utils/earTag';
import { getTodayLocalYmd } from '../utils/gestation';
import { computeAgeAtDeathDays, rectifyDeceasedAnimalAtomic } from '../utils/deathRectification';

interface DeathRectificationModalProps {
  animal: Animal;
  onClose: () => void;
  onSaved: () => void;
}

export const DeathRectificationModal: React.FC<DeathRectificationModalProps> = ({
  animal,
  onClose,
  onSaved
}) => {
  const today = getTodayLocalYmd();
  const [existingRecord, setExistingRecord] = useState<DeathRecord | null>(null);
  const [logs, setLogs] = useState<DeathRectificationLog[]>([]);

  const [auteur, setAuteur] = useState('Ghano (Propriétaire)');
  const [motif, setMotif] = useState('');
  const [dateDeces, setDateDeces] = useState(animal.date_deces?.slice(0, 10) || today);
  const [heureDeces, setHeureDeces] = useState('');
  const [statutCause, setStatutCause] = useState<DeathCauseStatus>('inconnue');
  const [causeDetail, setCauseDetail] = useState('');
  const [justificatifCause, setJustificatifCause] = useState('');
  const [symptomesObs, setSymptomesObs] = useState('');
  const [temperatureC, setTemperatureC] = useState('');
  const [tetee, setTetee] = useState('');
  const [soinsRecus, setSoinsRecus] = useState('');
  const [veterinaire, setVeterinaire] = useState('');
  const [autopsie, setAutopsie] = useState('');
  const [suiviMereFratrie, setSuiviMereFratrie] = useState('');
  const [coutDzd, setCoutDzd] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      const [rec, l] = await Promise.all([
        db.death_records.get(animal.id),
        db.death_rectification_logs.where('animal_id').equals(animal.id).toArray()
      ]);
      if (rec) {
        setExistingRecord(rec);
        setDateDeces(rec.date_deces);
        setHeureDeces(rec.heure_deces || '');
        setStatutCause(rec.statut_cause);
        setCauseDetail(rec.cause_detail || '');
        setJustificatifCause(rec.justificatif_cause || '');
        setSymptomesObs(rec.symptomes_observations || '');
        setTemperatureC(rec.temperature_c !== undefined ? String(rec.temperature_c) : '');
        setTetee(rec.tetee_observee || '');
        setSoinsRecus(rec.soins_recus || '');
        setVeterinaire(rec.veterinaire || '');
        setAutopsie(rec.autopsie || '');
        setSuiviMereFratrie(rec.suivi_mere_fratrie || '');
        setCoutDzd(rec.cout_dzd !== undefined ? String(rec.cout_dzd) : '');
      }
      setLogs(l.sort((a, b) => b.date_rectification.localeCompare(a.date_rectification)));
    };
    void load();
  }, [animal.id]);

  const originalRawText =
    existingRecord?.cause_originale_brute !== undefined
      ? existingRecord.cause_originale_brute
      : animal.cause_deces;
  const ageAtDeath = computeAgeAtDeathDays(animal, dateDeces);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await rectifyDeceasedAnimalAtomic({
        animalId: animal.id,
        auteur,
        role: 'proprietaire',
        motif,
        expectedVersion: existingRecord?.version,
        dateDeces,
        heureDeces: heureDeces || undefined,
        statutCause,
        causeDetail: causeDetail || undefined,
        justificatifCause: justificatifCause || undefined,
        symptomesObservations: symptomesObs || undefined,
        temperatureC: temperatureC ? parseFloat(temperatureC) : undefined,
        teteeObservee: tetee || undefined,
        soinsRecus: soinsRecus || undefined,
        veterinaire: veterinaire || undefined,
        autopsie: autopsie || undefined,
        suiviMereFratrie: suiviMereFratrie || undefined,
        coutDzd: coutDzd ? parseFloat(coutDzd) : undefined
      });
      alert(uiText('Fiche de mortalité rectifiée avec succès (statut décédé et rappels clos préservés).'));
      onSaved();
      onClose();
    } catch (err: any) {
      alert(err?.message || uiText('Erreur lors de la rectification.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose}></div>
      <form
        onSubmit={handleSave}
        className="relative bg-white rounded-t-3xl p-5 shadow-2xl max-h-[92vh] flex flex-col text-xs"
      >
        <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-3 flex-shrink-0"></div>
        <div className="flex justify-between items-start mb-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-800">
              {uiText("Compléter ou corriger le décès")}
            </h2>
            <p className="text-[11px] text-slate-500">
              {getAnimalDisplayTag(animal)} {uiText("• ID :")} {animal.id}
              {ageAtDeath !== null ? ` • ${uiText('Âge au décès')} : ${ageAtDeath} ${uiText('j')}` : uiText(' • Âge inconnu')}
              {animal.id_mere ? ` • Mère : ${animal.id_mere}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="bg-slate-100 text-slate-600 font-bold px-3 py-1.5 rounded-lg"
          >
            {uiText("Annuler")}
          </button>
        </div>

        <div className="overflow-y-auto flex-1 space-y-3 pr-1 pb-4">
          {originalRawText && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 space-y-1.5">
              <p className="font-extrabold text-amber-900">
                {uiText("Texte d'origine enregistré (conservé tel quel) :")}
              </p>
              <p className="text-slate-800 bg-white rounded-lg p-2 border border-amber-100">
                « {originalRawText} »
              </p>
              <button
                type="button"
                onClick={() => {
                  setSymptomesObs(prev => (prev ? `${prev} ; ${originalRawText}` : originalRawText));
                  setStatutCause('inconnue');
                }}
                className="text-[11px] font-bold text-amber-900 underline"
              >
                {uiText("Copier dans « Symptômes / Observations » et classer en « Cause inconnue »")}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-bold text-slate-600 mb-1">{uiText("Auteur *")}</label>
              <input required value={auteur} onChange={e => setAuteur(e.target.value)} className="w-full border rounded-lg p-2 font-semibold" />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">{uiText("Motif de rectification *")}</label>
              <input required value={motif} onChange={e => setMotif(e.target.value)} placeholder={uiText("Ex: préciser observation / date")} className="w-full border rounded-lg p-2 font-semibold" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-bold text-slate-600 mb-1">{uiText("Date réelle du décès *")}</label>
              <input
                type="date"
                required
                max={today}
                min={animal.date_naissance ? animal.date_naissance.slice(0, 10) : undefined}
                value={dateDeces}
                onChange={e => setDateDeces(e.target.value)}
                className="w-full border rounded-lg p-2 font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">{uiText("Heure (facultative)")}</label>
              <input type="time" value={heureDeces} onChange={e => setHeureDeces(e.target.value)} className="w-full border rounded-lg p-2" />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <label className="block font-extrabold text-slate-700">{uiText("Qualification de la cause *")}</label>
            <select
              value={statutCause}
              onChange={e => setStatutCause(e.target.value as DeathCauseStatus)}
              className="w-full border rounded-lg p-2 bg-white font-bold"
            >
              <option value="inconnue">{uiText("Cause inconnue")}</option>
              <option value="hypothese">{uiText("Hypothèse (non confirmée)")}</option>
              <option value="confirmee">{uiText("Cause confirmée (avec justificatif obligatoire)")}</option>
            </select>
            {statutCause !== 'inconnue' && (
              <input
                value={causeDetail}
                onChange={e => setCauseDetail(e.target.value)}
                placeholder={uiText("Libellé de la cause...")}
                className="w-full border rounded-lg p-2 bg-white"
              />
            )}
            {statutCause === 'confirmee' && (
              <input
                required
                value={justificatifCause}
                onChange={e => setJustificatifCause(e.target.value)}
                placeholder={uiText("Justificatif obligatoire (autopsie, avis vétérinaire, laboratoire) *")}
                className="w-full border border-rose-300 rounded-lg p-2 bg-white"
              />
            )}
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">{uiText("Symptômes & Observations (séparés de la cause)")}</label>
            <textarea rows={2} value={symptomesObs} onChange={e => setSymptomesObs(e.target.value)} placeholder={uiText("Ex: fièvre répétée, abattement...")} className="w-full border rounded-lg p-2" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input type="number" step="0.1" value={temperatureC} onChange={e => setTemperatureC(e.target.value)} placeholder={uiText("Température (°C)")} className="border rounded-lg p-2" />
            <input value={tetee} onChange={e => setTetee(e.target.value)} placeholder={uiText("Tétée observée")} className="border rounded-lg p-2" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input value={soinsRecus} onChange={e => setSoinsRecus(e.target.value)} placeholder={uiText("Soins reçus")} className="border rounded-lg p-2" />
            <input value={veterinaire} onChange={e => setVeterinaire(e.target.value)} placeholder={uiText("Vétérinaire")} className="border rounded-lg p-2" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input value={autopsie} onChange={e => setAutopsie(e.target.value)} placeholder={uiText("Autopsie / examens")} className="border rounded-lg p-2" />
            <input type="number" min="0" value={coutDzd} onChange={e => setCoutDzd(e.target.value)} placeholder={uiText("Coût (DZD)")} className="border rounded-lg p-2" />
          </div>

          <input value={suiviMereFratrie} onChange={e => setSuiviMereFratrie(e.target.value)} placeholder={uiText("Suivi de la mère et de la fratrie")} className="w-full border rounded-lg p-2" />

          {logs.length > 0 && (
            <div className="pt-2 space-y-1">
              <p className="font-extrabold text-slate-600 uppercase text-[10px]">
                {uiText("Journal des rectifications (")}{logs.length})
              </p>
              {logs.map(l => (
                <div key={l.id} className="bg-slate-50 border rounded-lg p-2 text-[10px]">
                  <strong>{l.champ}</strong> : « {l.ancienne_valeur || '—'} » → « {l.nouvelle_valeur || '—'} » ({l.auteur} · {l.date_rectification.slice(0, 10)} · {l.motif})
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 flex-shrink-0">
          <button type="button" onClick={onClose} className="bg-slate-100 text-slate-700 font-bold py-3 rounded-xl">
            {uiText("Annuler")}
          </button>
          <button type="submit" disabled={saving} className="bg-[#2C5E43] text-white font-bold py-3 rounded-xl disabled:bg-gray-300">
            {saving ? uiText('Enregistrement...') : uiText('Valider la rectification')}
          </button>
        </div>
      </form>
    </div>
  );
};
