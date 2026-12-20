import { uiText } from '../utils/uiText';
// src/components/GestationSection.tsx
import React, { useMemo } from 'react';
import type { Animal, GestationMode } from '../db';
import {
  GESTATION_AVERAGE_DAYS,
  GESTATION_EARLY_DAYS,
  GESTATION_LATE_DAYS,
  computeGestationFromMating,
  computeGestationFromEstimate,
  getTodayLocalYmd
} from '../utils/gestation';
import { getAnimalDisplayTag } from '../utils/earTag';

export interface GestationFormValue {
  estGestante: boolean;
  mode: GestationMode;
  dateSaillie: string;
  idBelier: string;
  dateConstat: string;
  moisEstimes: string;
  joursSup: string;
  origineEstimation: string;
  observations: string;
  // Préserver la date déjà enregistrée tant que l'utilisateur ne modifie pas les entrées de calcul
  existingDateAgnelagePrevue?: string;
  dirty?: boolean;
  legacy180j?: boolean;
}

export const createInitialGestationFormValue = (animal?: Animal | null): GestationFormValue => {
  const today = getTodayLocalYmd();
  if (!animal || !animal.est_gestante) {
    return {
      estGestante: false,
      mode: 'duree_estimee',
      dateSaillie: '',
      idBelier: '',
      dateConstat: today,
      moisEstimes: '',
      joursSup: '0',
      origineEstimation: '',
      observations: '',
      dirty: false
    };
  }
  return {
    estGestante: true,
    mode: animal.gestation_mode || (animal.date_saillie ? 'saillie_connue' : animal.date_agnelage_prevue ? 'duree_estimee' : 'duree_inconnue'),
    dateSaillie: animal.date_saillie || '',
    idBelier: animal.id_belier_saillie || '',
    dateConstat: animal.date_constat_gestation || today,
    moisEstimes: animal.mois_gestation !== undefined ? String(animal.mois_gestation) : '',
    joursSup: animal.jours_gestation_sup !== undefined ? String(animal.jours_gestation_sup) : '0',
    origineEstimation: animal.origine_estimation_gestation || '',
    observations: animal.observations_gestation || '',
    existingDateAgnelagePrevue: animal.date_agnelage_prevue,
    dirty: false,
    legacy180j: animal.gestation_legacy_180j
  };
};

export const buildAnimalGestationPatch = (
  val: GestationFormValue
): { patch: Partial<Animal>; error?: string } => {
  if (!val.estGestante) {
    return {
      patch: {
        est_gestante: false,
        gestation_mode: undefined,
        date_saillie: undefined,
        id_belier_saillie: undefined,
        mois_gestation: undefined,
        jours_gestation_sup: undefined,
        date_constat_gestation: undefined,
        date_agnelage_prevue: undefined,
        origine_estimation_gestation: undefined,
        observations_gestation: undefined,
        gestation_legacy_180j: false
      }
    };
  }

  const today = getTodayLocalYmd();

  if (val.mode === 'saillie_connue') {
    if (!val.dateSaillie) {
      return { patch: {}, error: 'Veuillez renseigner la date de saillie.' };
    }
    if (val.dateSaillie > today) {
      return { patch: {}, error: 'La date de saillie ne peut pas être dans le futur.' };
    }
    const calc = computeGestationFromMating(val.dateSaillie, today);
    return {
      patch: {
        est_gestante: true,
        gestation_mode: 'saillie_connue',
        date_saillie: val.dateSaillie,
        id_belier_saillie: val.idBelier || undefined,
        date_constat_gestation: val.dateConstat || today,
        mois_gestation: undefined,
        jours_gestation_sup: undefined,
        date_agnelage_prevue: calc.dateAgnelagePrevue,
        origine_estimation_gestation: 'Saillie connue',
        observations_gestation: val.observations.trim() || undefined,
        gestation_legacy_180j: false
      }
    };
  }

  if (val.mode === 'duree_estimee') {
    // Si la fiche a été rouverte SANS modification des paramètres de calcul,
    // on conserve la date prévisionnelle existante (ne JAMAIS recalculer depuis aujourd'hui !)
    if (!val.dirty && val.existingDateAgnelagePrevue) {
      return {
        patch: {
          est_gestante: true,
          gestation_mode: 'duree_estimee',
          date_constat_gestation: val.dateConstat || today,
          mois_gestation: val.moisEstimes !== '' ? parseFloat(val.moisEstimes) : undefined,
          jours_gestation_sup: val.joursSup !== '' ? parseInt(val.joursSup, 10) || 0 : 0,
          date_agnelage_prevue: val.existingDateAgnelagePrevue,
          origine_estimation_gestation: val.origineEstimation.trim() || undefined,
          observations_gestation: val.observations.trim() || undefined
        }
      };
    }

    const m = parseFloat(val.moisEstimes);
    const j = val.joursSup !== '' ? parseInt(val.joursSup, 10) : 0;
    if (isNaN(m) || m < 0 || m > 6) {
      return { patch: {}, error: 'Veuillez saisir un nombre de mois estimés entre 0 et 6.' };
    }
    if (isNaN(j) || j < 0 || j > 29) {
      return { patch: {}, error: 'Les jours supplémentaires doivent être compris entre 0 et 29.' };
    }
    const constat = val.dateConstat || today;
    if (constat > today) {
      return { patch: {}, error: 'La date du constat ne peut pas être dans le futur.' };
    }
    const calc = computeGestationFromEstimate(constat, m, j, today);
    return {
      patch: {
        est_gestante: true,
        gestation_mode: 'duree_estimee',
        date_saillie: undefined,
        id_belier_saillie: val.idBelier || undefined,
        date_constat_gestation: constat,
        mois_gestation: m,
        jours_gestation_sup: j,
        date_agnelage_prevue: calc.dateAgnelagePrevue,
        origine_estimation_gestation: val.origineEstimation.trim() || undefined,
        observations_gestation: val.observations.trim() || undefined,
        gestation_legacy_180j: false
      }
    };
  }

  // Mode C : durée inconnue (aucune date inventée)
  const constat = val.dateConstat || today;
  if (constat > today) {
    return { patch: {}, error: 'La date du constat ne peut pas être dans le futur.' };
  }
  return {
    patch: {
      est_gestante: true,
      gestation_mode: 'duree_inconnue',
      date_saillie: undefined,
      id_belier_saillie: val.idBelier || undefined,
      date_constat_gestation: constat,
      mois_gestation: undefined,
      jours_gestation_sup: undefined,
      date_agnelage_prevue: undefined,
      origine_estimation_gestation: val.origineEstimation.trim() || undefined,
      observations_gestation: val.observations.trim() || undefined,
      gestation_legacy_180j: false
    }
  };
};

interface GestationSectionProps {
  value: GestationFormValue;
  onChange: (next: GestationFormValue) => void;
  rams?: Animal[];
  compact?: boolean;
}

export const GestationSection: React.FC<GestationSectionProps> = ({
  value,
  onChange,
  rams = [],
  compact = false
}) => {
  const today = getTodayLocalYmd();

  const preview = useMemo(() => {
    if (!value.estGestante) return null;
    if (value.mode === 'saillie_connue' && value.dateSaillie) {
      return computeGestationFromMating(value.dateSaillie, today);
    }
    if (value.mode === 'duree_estimee') {
      if (!value.dirty && value.existingDateAgnelagePrevue) {
        return {
          mode: 'duree_estimee' as GestationMode,
          dateConstat: value.dateConstat,
          dateAgnelagePrevue: value.existingDateAgnelagePrevue,
          isOverdue: value.existingDateAgnelagePrevue < today,
          isPastLateWindow: false
        };
      }
      const m = parseFloat(value.moisEstimes);
      const j = value.joursSup !== '' ? parseInt(value.joursSup, 10) || 0 : 0;
      if (!isNaN(m) && m >= 0 && m <= 6 && value.dateConstat) {
        return computeGestationFromEstimate(value.dateConstat, m, j, today);
      }
    }
    return null;
  }, [value, today]);

  const update = (partial: Partial<GestationFormValue>, markDirty = true) => {
    onChange({
      ...value,
      ...partial,
      dirty: markDirty ? true : value.dirty
    });
  };

  return (
    <div className={`bg-pink-50/70 border border-pink-200 rounded-xl ${compact ? 'p-3' : 'p-4'} space-y-3`}>
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={value.estGestante}
          onChange={e => update({ estGestante: e.target.checked })}
          className="w-4 h-4 text-[#2C5E43] rounded"
        />
        <span className="text-xs font-extrabold text-pink-900">
          {uiText("Brebis gestante (référence")} {GESTATION_AVERAGE_DAYS} {uiText("j · fenêtre")} {GESTATION_EARLY_DAYS}–{GESTATION_LATE_DAYS} j)
        </span>
      </label>

      {value.estGestante && (
        <div className="space-y-3">
          {value.legacy180j && !value.dirty && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-2.5 text-[11px] font-semibold">
              {uiText("⚠️ Ancienne gestation enregistrée sur 6 mois (180 j). Vérifiez ou mettez à jour selon la durée réelle (")}{GESTATION_AVERAGE_DAYS} j).
            </div>
          )}

          {/* Sélecteur des 3 modes */}
          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => update({ mode: 'saillie_connue' })}
              className={`py-2 px-1.5 rounded-lg border text-center ${
                value.mode === 'saillie_connue'
                  ? 'bg-pink-600 text-white border-pink-600'
                  : 'bg-white text-pink-900 border-pink-200'
              }`}
            >
              {uiText("Saillie connue")}
            </button>
            <button
              type="button"
              onClick={() => update({ mode: 'duree_estimee' })}
              className={`py-2 px-1.5 rounded-lg border text-center ${
                value.mode === 'duree_estimee'
                  ? 'bg-pink-600 text-white border-pink-600'
                  : 'bg-white text-pink-900 border-pink-200'
              }`}
            >
              {uiText("Durée estimée")}
            </button>
            <button
              type="button"
              onClick={() => update({ mode: 'duree_inconnue' })}
              className={`py-2 px-1.5 rounded-lg border text-center ${
                value.mode === 'duree_inconnue'
                  ? 'bg-pink-600 text-white border-pink-600'
                  : 'bg-white text-pink-900 border-pink-200'
              }`}
            >
              {uiText("Durée inconnue")}
            </button>
          </div>

          {value.mode === 'saillie_connue' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-pink-900 mb-1">
                  {uiText("Date de saillie *")}
                </label>
                <input
                  type="date"
                  max={today}
                  value={value.dateSaillie}
                  onChange={e => update({ dateSaillie: e.target.value })}
                  className="w-full border border-pink-300 bg-white rounded-lg p-2 text-xs font-bold"
                />
              </div>
              {rams.length > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-pink-900 mb-1">
                    {uiText("Bélier (optionnel)")}
                  </label>
                  <select
                    value={value.idBelier}
                    onChange={e => update({ idBelier: e.target.value }, false)}
                    className="w-full border border-pink-300 bg-white rounded-lg p-2 text-xs font-bold"
                  >
                    <option value="">{uiText("Inconnu / Non précisé")}</option>
                    {rams.map(r => (
                      <option key={r.id} value={r.id}>
                        {getAnimalDisplayTag(r)} ({r.race})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {value.mode === 'duree_estimee' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-pink-900 mb-1">{uiText("Date constat *")}</label>
                  <input
                    type="date"
                    max={today}
                    value={value.dateConstat}
                    onChange={e => update({ dateConstat: e.target.value })}
                    className="w-full border border-pink-300 bg-white rounded-lg p-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-pink-900 mb-1">{uiText("Mois (0–6) *")}</label>
                  <input
                    type="number"
                    min="0"
                    max="6"
                    step="1"
                    value={value.moisEstimes}
                    onChange={e => update({ moisEstimes: e.target.value })}
                    placeholder={uiText("Ex: 3")}
                    className="w-full border border-pink-300 bg-white rounded-lg p-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-pink-900 mb-1">{uiText("+ Jours (0–29)")}</label>
                  <input
                    type="number"
                    min="0"
                    max="29"
                    step="1"
                    value={value.joursSup}
                    onChange={e => update({ joursSup: e.target.value })}
                    placeholder="0"
                    className="w-full border border-pink-300 bg-white rounded-lg p-2 text-xs font-bold"
                  />
                </div>
              </div>
              <input
                type="text"
                value={value.origineEstimation}
                onChange={e => update({ origineEstimation: e.target.value }, false)}
                placeholder={uiText("Origine de l'estimation (ex: vendeur, échographie, vétérinaire...)")}
                className="w-full border border-pink-200 bg-white rounded-lg p-2 text-xs"
              />
            </div>
          )}

          {value.mode === 'duree_inconnue' && (
            <div className="space-y-2">
              <div>
                <label className="block text-[11px] font-bold text-pink-900 mb-1">
                  {uiText("Date du constat *")}
                </label>
                <input
                  type="date"
                  max={today}
                  value={value.dateConstat}
                  onChange={e => update({ dateConstat: e.target.value })}
                  className="w-full border border-pink-300 bg-white rounded-lg p-2 text-xs font-bold"
                />
              </div>
              <p className="text-[11px] text-pink-800 bg-white/80 rounded-lg p-2 border border-pink-100">
                {uiText("Aucune date de saillie ni d'agnelage ne sera inventée. Vous pourrez compléter dès qu'un contrôle vétérinaire ou une échographie précise le stade.")}
              </p>
            </div>
          )}

          <input
            type="text"
            value={value.observations}
            onChange={e => update({ observations: e.target.value }, false)}
            placeholder={uiText("Observations gestation (optionnel)")}
            className="w-full border border-pink-200 bg-white rounded-lg p-2 text-xs"
          />

          {/* Aperçu calculé */}
          {preview?.dateAgnelagePrevue && (
            <div className="bg-white rounded-lg p-2.5 border border-pink-200 text-xs space-y-1">
              <p className="font-bold text-pink-900">
                {uiText("📅 Agnelage probable (147 j) :")}{' '}
                <span>{new Date(`${preview.dateAgnelagePrevue}T00:00:00`).toLocaleDateString('fr-FR')}</span>
              </p>
              {'dateAgnelageDebut' in preview && preview.dateAgnelageDebut && preview.dateAgnelageFin && (
                <p className="text-[11px] text-slate-600">
                  {uiText("Fenêtre indicative (")}{GESTATION_EARLY_DAYS}–{GESTATION_LATE_DAYS} j) :{' '}
                  {new Date(`${preview.dateAgnelageDebut}T00:00:00`).toLocaleDateString('fr-FR')} →{' '}
                  {new Date(`${preview.dateAgnelageFin}T00:00:00`).toLocaleDateString('fr-FR')}
                </p>
              )}
              {'inconsistencyWarning' in preview && preview.inconsistencyWarning && (
                <p className="text-[11px] font-bold text-amber-800 bg-amber-50 p-1.5 rounded">
                  ⚠️ {preview.inconsistencyWarning}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
