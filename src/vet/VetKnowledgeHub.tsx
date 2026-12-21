import { uiText } from '../utils/uiText';
import { Atlas, DiseasePhotoGallery, Pharmacy } from './FieldTools';
import {
  getReferencePhotosForDisease,
  REFERENCE_ATLAS_COVERED_DISEASE_IDS,
  REFERENCE_ATLAS_PHOTOS
} from './referenceAtlasData';
import { useLanguage } from '../context/LanguageContext';
// src/vet/VetKnowledgeHub.tsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  db,
  type AnatomicalZone,
  type Animal,
  type DeathRecord,
  type DeathRectificationLog,
  type DiseaseFamily,
  type HealthRecord,
  type IssueGestationRecord,
  type Lot,
  type VetCaseRecord,
  type VetDiseaseRecord,
  type VetInterventionRecord,
  type VetObservation,
  type VetProductRecord
} from '../db';
import {
  ALL_ANATOMICAL_ZONES,
  ALL_DISEASE_FAMILIES,
  ensureSeedVetLibrary
} from './diseaseLibraryData';
import {
  archiveVetDiseaseAtomic,
  computeDiseaseLibraryCoverage,
  saveVetDiseaseAtomic,
  splitCatalogVsObservedInHerd
} from './diseaseLibraryEngine';
import {
  createVetCaseAtomic,
  exploreDiseasesBySymptomsAndZones,
  resolveAndDeduplicateTargetAnimals,
  updateCaseDiagnosticStatusAtomic
} from './vetDeclarationEngine';
import {
  archiveVetProductAtomic,
  checkWithdrawalBeforeSale,
  recordVetInterventionAtomic,
  saveVetProductAtomic
} from './vetProductsEngine';

const normalizeSearchText = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
import {
  buildShareableVetDossierPreview,
  computeSanitaryMemoryDashboard,
  exploreGenealogicalHealthAntecedents
} from './vetMemoryStats';
import { getAnimalDisplayTag } from '../utils/earTag';
import { getTodayLocalYmd } from '../utils/gestation';

export type VetHubTab = 'maladies' | 'declarer' | 'produits' | 'memoire';

interface VetKnowledgeHubProps {
  activeTab: VetHubTab;
  onDataChanged?: () => void;
}

export const VetKnowledgeHub: React.FC<VetKnowledgeHubProps> = ({
  activeTab,
  onDataChanged
}) => {
  const isAr = useLanguage().language === 'ar';
  const today = getTodayLocalYmd();
  const [diseases, setDiseases] = useState<VetDiseaseRecord[]>([]);
  const [products, setProducts] = useState<VetProductRecord[]>([]);
  const [cases, setCases] = useState<VetCaseRecord[]>([]);
  const [interventions, setInterventions] = useState<VetInterventionRecord[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [healthRecords, setHealthRecords] = useState<HealthRecord[]>([]);
  const [observations, setObservations] = useState<VetObservation[]>([]);
  const [issues, setIssues] = useState<IssueGestationRecord[]>([]);
  const [deathRecords, setDeathRecords] = useState<DeathRecord[]>([]);
  const [deathLogs, setDeathLogs] = useState<DeathRectificationLog[]>([]);
  const [selectedDiseaseDetail, setSelectedDiseaseDetail] = useState<VetDiseaseRecord | null>(null);
  const [atlasCompareId, setAtlasCompareId] = useState<string>('');
  const [atlasCompareTrigger, setAtlasCompareTrigger] = useState<number>(0);
  const [productSearch, setProductSearch] = useState('');
  const [editingProduct, setEditingProduct] = useState<VetProductRecord | null>(null);

  // Filtres Maladies
  const [diseaseSearch, setDiseaseSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState<DiseaseFamily | 'all'>('all');
  const [validationFilter, setValidationFilter] = useState<'all' | 'verifie' | 'brouillon'>('all');
  const [showArchivedDiseases, setShowArchivedDiseases] = useState(false);
  const [showAddDisease, setShowAddDisease] = useState(false);
  const [newDisNameFr, setNewDisNameFr] = useState('');
  const [newDisNameAr, setNewDisNameAr] = useState('');
  const [newDisDz, setNewDisDz] = useState('');
  const [newDisFamily, setNewDisFamily] = useState<DiseaseFamily>('bacterienne');
  const [newDisSigns, setNewDisSigns] = useState('');
  const [newDisSource, setNewDisSource] = useState('');

  // Exploration & Déclaration
  const [selectedZones, setSelectedZones] = useState<AnatomicalZone[]>([]);
  const [presentSignsInput, setPresentSignsInput] = useState('');
  const [absentSignsInput, setAbsentSignsInput] = useState('');
  const [caseTitle, setCaseTitle] = useState('');
  const [caseDate, setCaseDate] = useState(today);
  const [caseDiseaseId, setCaseDiseaseId] = useState('');
  const [caseTargetType, setCaseTargetType] = useState<'individuel' | 'selection' | 'lots' | 'cheptel'>('lots');
  const [selectedLotIds, setSelectedLotIds] = useState<number[]>([]);
  const [selectedAnimalIds, setSelectedAnimalIds] = useState<string[]>([]);
  const [excludedAnimalIds, setExcludedAnimalIds] = useState<string[]>([]);
  const [caseTemp, setCaseTemp] = useState('');
  const [caseQuarantine, setCaseQuarantine] = useState(false);
  const [caseCost, setCaseCost] = useState('');
  const [caseObs, setCaseObs] = useState('');
  const [caseSubmitId, setCaseSubmitId] = useState(() => `case-ui-${Date.now().toString(36)}`);

  // Produits & MOUAFKI
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodSub, setProdSub] = useState('');
  const [prodCat, setProdCat] = useState<VetProductRecord['categorie']>('vaccin');
  const [prodMeatDays, setProdMeatDays] = useState('');
  const [prodMilkDays, setProdMilkDays] = useState('');
  const [prodSource, setProdSource] = useState('');
  const [actStatus, setActStatus] = useState<'prevu' | 'realise'>('realise');
  const [actType, setActType] = useState<VetInterventionRecord['type_acte']>('vaccin');
  const [actProdId, setActProdId] = useState('');
  const [actProdName, setActProdName] = useState('');
  const [actDose, setActDose] = useState('');
  const [actPrescriber, setActPrescriber] = useState('');
  const [actDateReelle, setActDateReelle] = useState(today);
  const [actDateRappel, setActDateRappel] = useState('');
  const [actAnimalIds, setActAnimalIds] = useState<string[]>([]); // Commence à ZÉRO animal sélectionné !

  // Mémoire sanitaire & Dossier partageable
  const [memLotFilter, setMemLotFilter] = useState<string>('all');
  const [memThresholdPct, setMemThresholdPct] = useState<number>(20);
  const [shareAnimalId, setShareAnimalId] = useState<string>('');
  const [sharePreviewText, setSharePreviewText] = useState<string>('');

  const loadAll = async () => {
    await ensureSeedVetLibrary();
    const [d, p, c, iv, a, l, h, o, iss, dr, dl] = await Promise.all([
      db.vet_diseases.toArray(),
      db.vet_products.toArray(),
      db.vet_cases.toArray(),
      db.vet_interventions.toArray(),
      db.animals.toArray(),
      db.lots.toArray(),
      db.health_records.toArray(),
      db.vet_observations.toArray(),
      db.issues_gestation.toArray(),
      db.death_records.toArray(),
      db.death_rectification_logs.toArray()
    ]);
    setDiseases(d);
    setProducts(p);
    setCases(c.sort((x, y) => y.date_debut.localeCompare(x.date_debut)));
    setInterventions(iv.sort((x, y) => (y.date_reelle || y.date_prevue || '').localeCompare(x.date_reelle || x.date_prevue || '')));
    setAnimals(a);
    setLots(l);
    setHealthRecords(h);
    setObservations(o);
    setIssues(iss);
    setDeathRecords(dr);
    setDeathLogs(dl);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const coverage = useMemo(() => computeDiseaseLibraryCoverage(diseases), [diseases]);
  const { observedInHerd, generalCatalog } = useMemo(
    () => splitCatalogVsObservedInHerd(diseases, cases, healthRecords),
    [diseases, cases, healthRecords]
  );

  const filterDiseasesList = (list: VetDiseaseRecord[]) =>
    list.filter(d => {
      if (!showArchivedDiseases && d.archivee) return false;
      if (familyFilter !== 'all' && d.famille !== familyFilter) return false;
      if (validationFilter !== 'all' && d.statut_validation !== validationFilter) return false;
      if (!diseaseSearch.trim()) return true;
      const q = normalizeSearchText(diseaseSearch);
      return (
        normalizeSearchText(d.nom_fr).includes(q) ||
        normalizeSearchText(d.nom_ar).includes(q) ||
        d.appellations_dz.some(a => normalizeSearchText(a).includes(q)) ||
        d.synonymes.some(s => normalizeSearchText(s).includes(q)) ||
        d.signes.some(s => normalizeSearchText(s).includes(q) || normalizeSearchText(uiText(s)).includes(q))
      );
    });

  const explorationMatches = useMemo(() => {
    const pres = presentSignsInput.split(',').map(s => s.trim()).filter(Boolean);
    const abs = absentSignsInput.split(',').map(s => s.trim()).filter(Boolean);
    if (pres.length === 0 && abs.length === 0 && selectedZones.length === 0) return [];
    return exploreDiseasesBySymptomsAndZones(diseases, {
      presentSymptoms: pres,
      absentSymptoms: abs,
      zones: selectedZones
    }).slice(0, 8);
  }, [diseases, presentSignsInput, absentSignsInput, selectedZones]);

  const previewTargetAnimals = useMemo(
    () =>
      resolveAndDeduplicateTargetAnimals({
        targetType: caseTargetType,
        selectedAnimalIds,
        selectedLotIds,
        excludedAnimalIds,
        allAnimals: animals,
        allLots: lots
      }),
    [caseTargetType, selectedAnimalIds, selectedLotIds, excludedAnimalIds, animals, lots]
  );

  const memoryStats = useMemo(
    () =>
      computeSanitaryMemoryDashboard({
        animals,
        lots,
        cases,
        interventions,
        healthRecords,
        observations,
        lotId: memLotFilter === 'all' ? undefined : Number(memLotFilter),
        vigilanceThresholdPct: memThresholdPct
      }),
    [animals, lots, cases, interventions, healthRecords, observations, memLotFilter, memThresholdPct]
  );

  const livingAnimals = useMemo(
    () => animals.filter(a => a.statut !== 'decede' && a.statut !== 'vendu' && a.statut !== 'restitue' && !a.est_mort_ne),
    [animals]
  );

  // === ONGLET 1 : BIBLIOTHÈQUE DES MALADIES OVINES ===
  if (activeTab === 'maladies') {
    const observedFiltered = filterDiseasesList(observedInHerd);
    const catalogFiltered = filterDiseasesList(generalCatalog);

    const openInAtlasComparator = (diseaseId: string) => {
      setAtlasCompareId(diseaseId);
      setAtlasCompareTrigger(n => n + 1);
    };

    return (
      <div className="space-y-4">
        <Atlas
          items={diseases}
          cases={cases}
          reload={loadAll}
          focusDiseaseId={atlasCompareId}
          focusTrigger={atlasCompareTrigger}
        />
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm space-y-2">
          <div className="flex justify-between items-center">
            <h2 className="text-xs font-extrabold uppercase text-slate-700">
              {uiText("Couverture Bibliothèque Ovine (Hors connexion)")}
            </h2>
            <button
              type="button"
              onClick={() => setShowAddDisease(v => !v)}
              className="bg-[#2C5E43] text-white text-xs font-bold px-3 py-1.5 rounded-lg"
            >
              {showAddDisease ? uiText('Fermer') : uiText('+ Nouvelle fiche')}
            </button>
          </div>
          <p className="text-xs text-slate-600">
            <strong>{coverage.totalActive}</strong> {uiText("fiches actives sur l'objectif progressif")}{' '}
            <strong dir="ltr">{coverage.targetMin}–{coverage.targetMax}</strong> ({coverage.progressPctMin} %) •{' '}
            <span className="text-emerald-700 font-bold">{coverage.verifiedCount} {uiText("vérifiée(s)")}</span> •{' '}
            <span className="text-amber-700 font-bold">{coverage.draftCount} {uiText("brouillon(s)")}</span> {uiText("• 15/15 familles représentées.")}
          </p>
          <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
            {isAr
              ? `أطلس الصور المرجعية (دون اتصال): ${REFERENCE_ATLAS_COVERED_DISEASE_IDS.length} / 30 بطاقة مصورة (${REFERENCE_ATLAS_PHOTOS.length} صورة موثقة · ${30 - REFERENCE_ATLAS_COVERED_DISEASE_IDS.length} بدون صورة حالياً). افتح أي بطاقة لمشاهدة الصور فوراً.`
              : `Atlas photos de référence (hors ligne) : ${REFERENCE_ATLAS_COVERED_DISEASE_IDS.length}/30 fiches illustrées (${REFERENCE_ATLAS_PHOTOS.length} photos sourcées · ${30 - REFERENCE_ATLAS_COVERED_DISEASE_IDS.length} lacunes documentées). Touchez une fiche pour voir ses photos.`}
          </p>
        </div>

        {showAddDisease && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 space-y-2.5 text-xs">
            <h3 className="font-extrabold text-emerald-900">{uiText("Ajouter une fiche maladie (hors connexion)")}</h3>
            <div className="grid grid-cols-2 gap-2">
              <input value={newDisNameFr} onChange={e => setNewDisNameFr(e.target.value)} placeholder={uiText("Nom français *")} className="border rounded-lg p-2 bg-white" />
              <input value={newDisNameAr} onChange={e => setNewDisNameAr(e.target.value)} placeholder={uiText("Nom arabe")} className="border rounded-lg p-2 bg-white" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input value={newDisDz} onChange={e => setNewDisDz(e.target.value)} placeholder={uiText("Appellations algériennes (virgules)")} className="border rounded-lg p-2 bg-white" />
              <select value={newDisFamily} onChange={e => setNewDisFamily(e.target.value as DiseaseFamily)} className="border rounded-lg p-2 bg-white font-bold">
                {ALL_DISEASE_FAMILIES.map(f => (
                  <option key={f.id} value={f.id}>{f.labelFr}</option>
                ))}
              </select>
            </div>
            <input value={newDisSigns} onChange={e => setNewDisSigns(e.target.value)} placeholder={uiText("Signes cliniques (séparés par des virgules)")} className="w-full border rounded-lg p-2 bg-white" />
            <input value={newDisSource} onChange={e => setNewDisSource(e.target.value)} placeholder={uiText("Source documentaire / vétérinaire")} className="w-full border rounded-lg p-2 bg-white" />
            <button
              type="button"
              onClick={async () => {
                if (!newDisNameFr.trim()) return alert(uiText('Nom français obligatoire.'));
                const id = `DIS-CUSTOM-${Date.now().toString(36).toUpperCase()}`;
                await saveVetDiseaseAtomic({
                  id,
                  nom_fr: newDisNameFr.trim(),
                  nom_ar: newDisNameAr.trim() || newDisNameFr.trim(),
                  appellations_dz: newDisDz.split(',').map(s => s.trim()).filter(Boolean),
                  synonymes: [],
                  famille: newDisFamily,
                  signes: newDisSigns.split(',').map(s => s.trim()).filter(Boolean),
                  zones_anatomiques: ['general_neonatal'],
                  categories_risque: ['Ovins'],
                  facteurs_favorisants: [],
                  affections_similaires: [],
                  gravite: 'moderee',
                  contagion: 'faible',
                  urgence: 'rapide',
                  examens_confirmation: ['Examen vétérinaire'],
                  prevention: [],
                  source: newDisSource.trim() || 'Saisie éleveur / vétérinaire',
                  date_reference: today,
                  version: '1.0',
                  statut_validation: 'brouillon',
                  archivee: false
                });
                setNewDisNameFr('');
                setNewDisNameAr('');
                setNewDisDz('');
                setNewDisSigns('');
                setNewDisSource('');
                setShowAddDisease(false);
                await loadAll();
              }}
              className="w-full bg-[#2C5E43] text-white font-bold py-2.5 rounded-xl"
            >
              {uiText("Enregistrer la fiche (Brouillon)")}
            </button>
          </div>
        )}

        {/* Barre de recherche et filtres */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2 text-xs">
          <input
            type="text"
            value={diseaseSearch}
            onChange={e => setDiseaseSearch(e.target.value)}
            placeholder={uiText("Rechercher (FR, arabe, nom algérien ex: Boufertitou, Djerab, signe...)")}
            className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-slate-50"
          />
          <div className="grid grid-cols-2 gap-2">
            <select value={familyFilter} onChange={e => setFamilyFilter(e.target.value as any)} className="border rounded-lg p-2 bg-white font-semibold">
              <option value="all">{uiText("Toutes les familles (15)")}</option>
              {ALL_DISEASE_FAMILIES.map(f => (
                <option key={f.id} value={f.id}>{isAr ? f.labelAr : f.labelFr + ' (' + f.labelAr + ')'}</option>
              ))}
            </select>
            <select value={validationFilter} onChange={e => setValidationFilter(e.target.value as any)} className="border rounded-lg p-2 bg-white font-semibold">
              <option value="all">{uiText("Brouillons + Vérifiées")}</option>
              <option value="verifie">{uiText("Références vérifiées uniquement")}</option>
              <option value="brouillon">{uiText("Brouillons uniquement")}</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-[11px] text-slate-600">
            <input type="checkbox" checked={showArchivedDiseases} onChange={e => setShowArchivedDiseases(e.target.checked)} />
            {uiText("Afficher les fiches archivées (")}{coverage.totalArchived})
          </label>
        </div>

        {/* Section 1 : Observées dans le cheptel */}
        <div className="space-y-2">
          <h3 className="text-xs font-extrabold uppercase text-rose-800 px-1">
            {uiText("Affections déjà observées dans le cheptel (")}{observedFiltered.length})
          </h3>
          {observedFiltered.length === 0 ? (
            <p className="text-xs text-slate-400 bg-white rounded-xl p-3 border border-slate-100">
              {uiText("Aucune affection correspondante n'a encore été observée dans le cheptel.")}
            </p>
          ) : (
            observedFiltered.map(d => {
              const refCount = getReferencePhotosForDisease(d.id).length;
              const isOpen = selectedDiseaseDetail?.id === d.id;
              return (
              <div
                key={d.id}
                onClick={() => setSelectedDiseaseDetail(isOpen ? null : d)}
                className="bg-rose-50/50 border border-rose-200 hover:border-rose-400 rounded-xl p-3 text-xs space-y-1.5 cursor-pointer"
              >
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <p className="font-extrabold text-slate-800">{isAr ? d.nom_ar || d.nom_fr : d.nom_fr + ' • ' + d.nom_ar}</p>
                    {d.appellations_dz.length > 0 && (
                      <p className="text-[11px] text-rose-700 font-semibold">{uiText("DZ :")} {d.appellations_dz.join(', ')}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${refCount > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                      {refCount > 0 ? `📷 ${refCount}` : (isAr ? 'بلا صورة' : '0 photo')}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${d.statut_validation === 'verifie' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {d.statut_validation === 'verifie' ? uiText('Vérifiée') : uiText('Brouillon')}
                    </span>
                  </div>
                </div>
                <p className="text-slate-600">{uiText("Signes :")} {d.signes.map(uiText).join(isAr ? '، ' : ', ')}</p>
                {isOpen && (
                  <DiseasePhotoGallery disease={d} reload={loadAll} onCompare={openInAtlasComparator} />
                )}
              </div>
              );
            })
          )}
        </div>

        {/* Section 2 : Catalogue général */}
        <div className="space-y-2">
          <h3 className="text-xs font-extrabold uppercase text-slate-600 px-1">
            {uiText("Catalogue général (")}{catalogFiltered.length}{uiText(") — touchez une fiche pour l'ouvrir")}
          </h3>
          {catalogFiltered.map(d => {
            const refCount = getReferencePhotosForDisease(d.id).length;
            const privCount = d.atlas?.length || 0;
            const isOpen = selectedDiseaseDetail?.id === d.id;
            return (
            <div
              key={d.id}
              onClick={() => setSelectedDiseaseDetail(isOpen ? null : d)}
              className="bg-white border border-slate-200 hover:border-[#2C5E43] rounded-xl p-3 text-xs space-y-1.5 shadow-sm cursor-pointer"
            >
              <div className="flex justify-between items-start gap-2">
                <div>
                  <p className="font-extrabold text-slate-800">{isAr ? d.nom_ar || d.nom_fr : d.nom_fr + ' — ' + d.nom_ar}</p>
                  <p className="text-[10px] text-slate-500">
                    {uiText("ID :")} {d.id} {uiText("• Famille :")} {isAr ? ALL_DISEASE_FAMILIES.find(f => f.id === d.famille)?.labelAr || d.famille : d.famille}
                    {d.appellations_dz.length > 0 ? ` • ${uiText('DZ :')} ${d.appellations_dz.join(', ')}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${refCount > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                    {refCount > 0
                      ? `📷 ${refCount}${privCount > 0 ? `+${privCount}` : ''}`
                      : privCount > 0
                      ? `📷 ${privCount}`
                      : isAr
                      ? 'بلا صورة'
                      : '0 réf.'}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${d.statut_validation === 'verifie' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {d.statut_validation === 'verifie' ? uiText('Vérifiée') : uiText('Brouillon')}
                  </span>
                </div>
              </div>
              <p className="text-slate-700"><strong>{uiText("Signes :")}</strong> {d.signes.map(uiText).join(isAr ? '، ' : ', ')}</p>
              {isOpen && (
                <div className="space-y-2">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1 text-[11px]">
                    <p><strong>{uiText("Gravité :")}</strong> {uiText(d.gravite)} • <strong>{uiText("Contagion :")}</strong> {uiText(d.contagion)} • <strong>{uiText("Urgence :")}</strong> {uiText(d.urgence)}</p>
                    {d.impact_gestation_agneaux && <p><strong>{uiText("Gestation / Agneaux :")}</strong> {uiText(d.impact_gestation_agneaux)}</p>}
                    {d.examens_confirmation.length > 0 && <p><strong>{uiText("Examens :")}</strong> {d.examens_confirmation.map(uiText).join(isAr ? '، ' : ', ')}</p>}
                    {d.prevention.length > 0 && <p><strong>{uiText("Prévention :")}</strong> {d.prevention.map(uiText).join(isAr ? '، ' : ', ')}</p>}
                  </div>
                  <DiseasePhotoGallery disease={d} reload={loadAll} onCompare={openInAtlasComparator} />
                </div>
              )}
              {d.risque_humain && <p className="text-[11px] text-rose-700"><strong>{uiText("Risque humain :")}</strong> {uiText(d.risque_humain)}</p>}
              <p className="text-[10px] text-slate-400">{uiText("Source :")} {uiText(d.source)} (v{d.version} · {d.date_reference})</p>
              <div className="flex gap-2 pt-1" onClick={e => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={async () => {
                    await saveVetDiseaseAtomic({
                      ...d,
                      statut_validation: d.statut_validation === 'verifie' ? 'brouillon' : 'verifie',
                      valide_par: d.statut_validation === 'verifie' ? undefined : 'Propriétaire / Vétérinaire'
                    });
                    await loadAll();
                  }}
                  className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg font-bold text-[11px]"
                >
                  {d.statut_validation === 'verifie' ? uiText('Repasser en brouillon') : uiText('Marquer vérifiée')}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await archiveVetDiseaseAtomic(d.id, !d.archivee);
                    await loadAll();
                  }}
                  className="bg-slate-100 text-slate-600 px-2.5 py-1 rounded-lg font-bold text-[11px]"
                >
                  {d.archivee ? uiText('Désarchiver') : uiText('Archiver')}
                </button>
              </div>
            </div>
            );
          })}
        </div>
      </div>
    );
  }

  // === ONGLET 2 : EXPLORATION ANATOMIQUE / SYMPTÔMES & DÉCLARATION ATOMIQUE ===
  if (activeTab === 'declarer') {
    const toggleZone = (z: AnatomicalZone) =>
      setSelectedZones(prev => (prev.includes(z) ? prev.filter(x => x !== z) : [...prev, z]));

    return (
      <div className="space-y-4 text-xs">
        <details className="bg-white rounded-xl p-3">
          <summary className="cursor-pointer font-bold">{isAr?'أسئلة لتوثيق الملاحظات':'Questions pour préciser les observations'}</summary>
          {(isAr?['متى ظهرت العلامات؟','أين تقع بالضبط؟','كيف تطورت؟','هل تغير الأكل أو الحركة؟']:['Depuis quand les signes sont-ils visibles ?','Où exactement ?','Comment ont-ils évolué ?','Appétit ou déplacements modifiés ?']).map(q=>
            <button key={q} className="block py-2 text-emerald-800" onClick={()=>setCaseObs(v=>v.includes(q)?v:v+(v?'\n':'')+q+' ')}>+ {q}</button>)}
          {presentSignsInput.trim() && <button className="text-emerald-800 block py-2" onClick={()=>{
            const question=(isAr?'كم حيوانًا ظهرت عليه هذه العلامات؟ ':'Combien d’animaux présentent ces signes ? ')+presentSignsInput.trim();
            setCaseObs(v=>v.includes(question)?v:v+(v?'\n':'')+question+' ');
          }}>+ {isAr?'كم حيوانًا ظهرت عليه هذه العلامات؟':'Combien d’animaux présentent ces signes ?'}</button>}
          <textarea className="w-full border rounded p-2" value={caseObs} onChange={e=>setCaseObs(e.target.value)}/>
        </details>
        {/* Carte anatomique interactive + Symptômes */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3 shadow-sm">
          <h2 className="font-extrabold uppercase text-slate-700">
            {isAr ? "١. البحث حسب موضع الأعراض أو نوعها دون تشخيص آلي" : "1. Explorer par zone anatomique ou symptômes (sans diagnostic automatique)"}
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {ALL_ANATOMICAL_ZONES.map(z => {
              const active = selectedZones.includes(z.id);
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => toggleZone(z.id)}
                  className={`px-2.5 py-1.5 rounded-xl font-bold border transition-colors ${
                    active ? 'bg-[#2C5E43] text-white border-[#2C5E43]' : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {isAr ? z.labelAr : z.labelFr}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              value={presentSignsInput}
              onChange={e => setPresentSignsInput(e.target.value)}
              placeholder={isAr ? "الأعراض الموجودة مثل السعال والحمى والعرج" : "Symptômes PRÉSENTS (ex: toux, fièvre, boiterie)"}
              className="border border-emerald-300 rounded-lg p-2 bg-emerald-50/30"
            />
            <input
              value={absentSignsInput}
              onChange={e => setAbsentSignsInput(e.target.value)}
              placeholder={isAr ? "الأعراض غير الموجودة مثل الإسهال" : "Symptômes ABSENTS (ex: diarrhée)"}
              className="border border-rose-200 rounded-lg p-2 bg-rose-50/30"
            />
          </div>
          {explorationMatches.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-bold text-slate-500">
                {isAr ? "معلومات مرجعية حسب أوجه التشابه والاختلاف دون تقدير الاحتمالات" : "Pistes documentaires (correspondances & différences factuelles — aucune probabilité inventée) :"}
              </p>
              {explorationMatches.map(m => (
                <div key={m.disease.id} className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex justify-between items-start gap-2">
                  <div>
                    <p className="font-extrabold text-slate-800">{m.disease.nom_fr} ({m.disease.nom_ar})</p>
                    <p className="text-[11px] text-slate-600">{m.explanation}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCaseDiseaseId(m.disease.id);
                      if (!caseTitle) setCaseTitle(isAr ? 'اشتباه في ' + (m.disease.nom_ar || m.disease.nom_fr) : `Suspicion ${m.disease.nom_fr}`);
                    }}
                    className="bg-emerald-100 text-emerald-800 font-bold px-2 py-1 rounded-lg flex-shrink-0"
                  >
                    {isAr ? "ربط بالحالة" : "Associer"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Formulaire de déclaration unique (individuelle, sélection, lots, cheptel) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3 shadow-sm">
          <h2 className="font-extrabold uppercase text-slate-700">
            {isAr ? "٢. الإبلاغ عن حالة مرضية" : "2. Déclaration sanitaire unique (liste figée & atomique)"}
          </h2>
          <div className="grid grid-cols-2 gap-2">
            <input value={caseTitle} onChange={e => setCaseTitle(e.target.value)} placeholder={isAr ? "عنوان الحالة أو سبب الإبلاغ *" : "Titre / Motif du cas *"} className="border rounded-lg p-2 font-semibold" />
            <input type="date" max={today} value={caseDate} onChange={e => setCaseDate(e.target.value)} className="border rounded-lg p-2 font-semibold" />
          </div>
          <select value={caseDiseaseId} onChange={e => setCaseDiseaseId(e.target.value)} className="w-full border rounded-lg p-2 bg-white font-semibold">
            <option value="">{isAr ? "حالة دون تشخيص (يُحدّد لاحقًا)" : "Cas SANS diagnostic (à préciser plus tard)"}</option>
            {diseases.filter(d => !d.archivee).map(d => (
              <option key={d.id} value={d.id}>{isAr ? d.nom_ar || d.nom_fr : d.nom_fr + " (" + d.famille + ")"}</option>
            ))}
          </select>

          <div className="grid grid-cols-4 gap-1">
            {(['individuel', 'selection', 'lots', 'cheptel'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setCaseTargetType(t);
                  setExcludedAnimalIds([]);
                }}
                className={`py-2 rounded-lg font-bold capitalize border ${
                  caseTargetType === t ? 'bg-[#2C5E43] text-white border-[#2C5E43]' : 'bg-slate-50 text-slate-700'
                }`}
              >
                {isAr ? ({individuel:'فرد واحد',selection:'اختيار متعدد',lots:'مجموعات',cheptel:'القطيع'})[t] : t}
              </button>
            ))}
          </div>

          {caseTargetType === 'lots' && (
            <div className="flex flex-wrap gap-1.5">
              {lots.map(l => {
                const checked = l.id !== undefined && selectedLotIds.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() =>
                      l.id !== undefined &&
                      setSelectedLotIds(prev => (prev.includes(l.id!) ? prev.filter(x => x !== l.id) : [...prev, l.id!]))
                    }
                    className={`px-2.5 py-1.5 rounded-lg font-bold border ${checked ? 'bg-purple-700 text-white' : 'bg-white text-slate-700'}`}
                  >
                    {l.nom} ({l.effectif_N})
                  </button>
                );
              })}
            </div>
          )}

          {(caseTargetType === 'individuel' || caseTargetType === 'selection') && (
            <div className="max-h-36 overflow-y-auto border rounded-xl p-2 space-y-1">
              {livingAnimals.map(a => {
                const sel = selectedAnimalIds.includes(a.id);
                return (
                  <label key={a.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sel}
                      onChange={() =>
                        setSelectedAnimalIds(prev =>
                          caseTargetType === 'individuel'
                            ? [a.id]
                            : prev.includes(a.id)
                            ? prev.filter(x => x !== a.id)
                            : [...prev, a.id]
                        )
                      }
                    />
                    <span className="font-bold">{getAnimalDisplayTag(a)}</span>
                    <span className="text-slate-500">({a.race})</span>
                  </label>
                );
              })}
            </div>
          )}

          {/* Aperçu figé avant validation avec possibilité d'exclusion */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5">
            <p className="font-extrabold text-slate-700">
              {isAr ? 'عدد الحيوانات دون تكرار' : 'Animaux concernés avant validation (dédupliqués) :'} {previewTargetAnimals.length}
            </p>
            <div className="flex flex-wrap gap-1">
              {previewTargetAnimals.slice(0, 20).map(a => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setExcludedAnimalIds(prev => [...prev, a.id])}
                  title={uiText("Cliquer pour exclure cet animal")}
                  className="bg-white border border-slate-300 px-2 py-0.5 rounded-full text-[11px] font-bold hover:bg-rose-50"
                >
                  {getAnimalDisplayTag(a)} ×
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input type="number" step="0.1" value={caseTemp} onChange={e => setCaseTemp(e.target.value)} placeholder={isAr ? "الحرارة °م" : "Temp. °C"} className="border rounded-lg p-2" />
            <input type="number" min="0" value={caseCost} onChange={e => setCaseCost(e.target.value)} placeholder={isAr ? "التكلفة (دج)" : "Coût (DZD)"} className="border rounded-lg p-2" />
            <label className="flex items-center gap-1.5 font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2">
              <input type="checkbox" checked={caseQuarantine} onChange={e => setCaseQuarantine(e.target.checked)} />
              {isAr ? "الحجر الصحي" : "Quarantaine"}
            </label>
          </div>

          <textarea rows={2} value={caseObs} onChange={e => setCaseObs(e.target.value)} placeholder={isAr ? "الملاحظات السريرية…" : "Observations cliniques..."} className="w-full border rounded-lg p-2" />

          <button
            type="button"
            onClick={async () => {
              try {
                const res = await createVetCaseAtomic({
                  caseId: caseSubmitId,
                  titre: caseTitle,
                  dateDebut: caseDate,
                  cibleType: caseTargetType,
                  selectedAnimalIds,
                  selectedLotIds,
                  excludedAnimalIds,
                  maladieId: caseDiseaseId || undefined,
                  symptomesPresents: presentSignsInput.split(',').map(s => s.trim()).filter(Boolean),
                  symptomesAbsents: absentSignsInput.split(',').map(s => s.trim()).filter(Boolean),
                  zonesAnatomiques: selectedZones,
                  temperatureC: caseTemp ? parseFloat(caseTemp) : undefined,
                  quarantaine: caseQuarantine,
                  coutTotalDzd: caseCost ? parseFloat(caseCost) : undefined,
                  observations: caseObs
                });
                alert(isAr ? 'تم تسجيل الحالة. عدد الحيوانات · ' + res.vetCase.animal_ids.length : `Cas enregistré atomiquement pour ${res.vetCase.animal_ids.length} animal(aux) !`);
                setCaseSubmitId(`case-ui-${Date.now().toString(36)}`);
                setCaseTitle('');
                setCaseObs('');
                setExcludedAnimalIds([]);
                await loadAll();
                onDataChanged?.();
              } catch (err: any) {
                alert(isAr ? (!caseTitle.trim() ? 'أدخل عنوان الحالة أو سبب الإبلاغ.' : !previewTargetAnimals.length ? 'اختر حيوانًا حيًا واحدًا على الأقل.' : 'تعذر تسجيل البلاغ. ' + (err?.message || '')) : err?.message || 'Erreur lors de la déclaration.');
              }
            }}
            className="w-full bg-[#2C5E43] text-white font-bold py-3 rounded-xl"
          >
            {isAr ? 'تأكيد البلاغ الصحي' : 'Valider la déclaration sanitaire'} ({previewTargetAnimals.length} {isAr ? 'رأس' : 'têtes'})
          </button>
        </div>

        {/* Liste des cas récents avec évolution & changement de statut historisé */}
        {cases.length > 0 && (
          <div className="space-y-2">
            <h3 className="font-extrabold uppercase text-slate-600 px-1">{uiText("Cas enregistrés (")}{cases.length})</h3>
            {cases.slice(0, 10).map(c => (
              <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="font-extrabold text-slate-800">{c.titre}</span>
                  <span className="text-[10px] font-bold bg-slate-100 px-2 py-0.5 rounded-full">{c.statut_diagnostic}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {c.date_debut} • {c.animal_ids.length} {uiText("animal(aux) • Évolution :")} <strong>{c.evolution}</strong>
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      const vet = window.prompt(uiText('Nom du vétérinaire confirmant le diagnostic * :'), '');
                      if (!vet?.trim()) return;
                      const obs = window.prompt(uiText('Observations / justificatif de confirmation * :'), '');
                      if (!obs?.trim()) return;
                      const preuve = window.prompt(uiText('Référence preuve / analyse (facultatif) :'), '') || undefined;
                      try {
                        await updateCaseDiagnosticStatusAtomic(c.id, 'confirme_vet', undefined, undefined, {
                          veterinaire: vet,
                          dateConfirmation: today,
                          observations: obs,
                          preuveRef: preuve
                        });
                        await loadAll();
                      } catch (err: any) {
                        alert(err?.message || 'Confirmation refusée.');
                      }
                    }}
                    className="bg-emerald-50 text-emerald-800 px-2 py-1 rounded-lg font-bold text-[10px]"
                  >
                    {uiText("Confirmer (Vét.)")}
                  </button>
                  <button type="button" onClick={async () => { await updateCaseDiagnosticStatusAtomic(c.id, c.statut_diagnostic, 'Guérison constatée', 'gueri'); await loadAll(); }} className="bg-blue-50 text-blue-800 px-2 py-1 rounded-lg font-bold text-[10px]">
                    {isAr ? "تسجيل الشفاء" : "Marquer guéri"}
                  </button>
                  <button type="button" onClick={async () => { await updateCaseDiagnosticStatusAtomic(c.id, 'hypothese_ecartee', 'Hypothèse écartée'); await loadAll(); }} className="bg-slate-100 text-slate-700 px-2 py-1 rounded-lg font-bold text-[10px]">
                    {uiText("Écarter hypothèse")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // === ONGLET 3 : MÉDICAMENTS, VACCINS & DÉLAIS ===
  if (activeTab === 'produits') {
    const filteredProducts = products.filter(p => {
      if (p.archive) return false;
      if (!productSearch.trim()) return true;
      const q = normalizeSearchText(productSearch);
      return (
        normalizeSearchText(uiText(p.nom_commercial)).includes(q) || normalizeSearchText(p.nom_commercial).includes(q) ||
        normalizeSearchText(uiText(p.substance_active)).includes(q) || normalizeSearchText(p.substance_active).includes(q) ||
        normalizeSearchText(uiText(p.categorie)).includes(q) || normalizeSearchText(p.categorie).includes(q)
      );
    });

    const mapProductCategoryToActType = (
      cat: VetProductRecord['categorie']
    ): VetInterventionRecord['type_acte'] => {
      if (cat === 'vaccin') return 'vaccin';
      if (cat === 'antiparasitaire') return 'deparasitage';
      return 'traitement';
    };

    return (
      <div className="space-y-4 text-xs">
        <Pharmacy items={products.filter(x=>!x.archive)} reload={loadAll}/>
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-sm">
          <div className="flex justify-between items-center">
            <h2 className="font-extrabold uppercase text-slate-700">
              {uiText("Bibliothèque Produits & Vaccins (")}{filteredProducts.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setProdName('');
                setProdSub('');
                setProdMeatDays('');
                setProdMilkDays('');
                setProdSource('');
                setShowAddProduct(v => !v);
              }}
              className="bg-[#2C5E43] text-white font-bold px-3 py-1.5 rounded-lg"
            >
              {showAddProduct ? uiText('Fermer') : uiText('+ Produit')}
            </button>
          </div>

          <input
            type="text"
            value={productSearch}
            onChange={e => setProductSearch(e.target.value)}
            placeholder={uiText("Rechercher un produit dès les premières lettres (sans accents)...")}
            className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3 py-2"
          />

          {showAddProduct && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2">
              <p className="font-extrabold text-emerald-900">
                {editingProduct ? `${uiText('Modifier')} : ${editingProduct.nom_commercial}` : uiText('Nouveau produit')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input value={prodName} onChange={e => setProdName(e.target.value)} placeholder={uiText("Nom commercial *")} className="border rounded-lg p-2 bg-white" />
                <input value={prodSub} onChange={e => setProdSub(e.target.value)} placeholder={uiText("Substance active *")} className="border rounded-lg p-2 bg-white" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select value={prodCat} onChange={e => setProdCat(e.target.value as any)} className="border rounded-lg p-2 bg-white font-bold">
                  <option value="vaccin">{uiText("Vaccin")}</option>
                  <option value="antibiotique">{uiText("Antibiotique")}</option>
                  <option value="antiparasitaire">{uiText("Antiparasitaire")}</option>
                  <option value="anti_inflammatoire">{uiText("Anti-inflammatoire")}</option>
                  <option value="vitamine_mineral">{uiText("Vitamine / Minéral")}</option>
                  <option value="antiseptique">{uiText("Antiseptique")}</option>
                </select>
                <input type="number" min="0" value={prodMeatDays} onChange={e => setProdMeatDays(e.target.value)} placeholder={uiText("Délai viande (j)")} className="border rounded-lg p-2 bg-white" />
                <input type="number" min="0" value={prodMilkDays} onChange={e => setProdMilkDays(e.target.value)} placeholder={uiText("Délai lait (j)")} className="border rounded-lg p-2 bg-white" />
              </div>
              <input value={prodSource} onChange={e => setProdSource(e.target.value)} placeholder={uiText("Source notice Algérie (laisser délais vides si inconnus)")} className="w-full border rounded-lg p-2 bg-white" />
              <button
                type="button"
                onClick={async () => {
                  if (!prodName.trim() || !prodSub.trim()) return alert(uiText('Nom commercial et substance obligatoires.'));
                  await saveVetProductAtomic({
                    ...(editingProduct ? await db.vet_products.get(editingProduct.id) || editingProduct : {
                      id: `PROD-${Date.now().toString(36).toUpperCase()}`,
                      indications: [],
                      maladie_ids: [],
                      prescription_requise: true,
                      statut_validation: 'brouillon' as const,
                      archive: false
                    }),
                    nom_commercial: prodName.trim(),
                    categorie: prodCat,
                    substance_active: prodSub.trim(),
                    delai_viande_jours: prodMeatDays !== '' ? parseInt(prodMeatDays, 10) : undefined,
                    delai_lait_jours: prodMilkDays !== '' ? parseInt(prodMilkDays, 10) : undefined,
                    source_delais: prodSource.trim() || undefined
                  });
                  setEditingProduct(null);
                  setProdName('');
                  setProdSub('');
                  setProdMeatDays('');
                  setProdMilkDays('');
                  setProdSource('');
                  setShowAddProduct(false);
                  await loadAll();
                }}
                className="w-full bg-[#2C5E43] text-white font-bold py-2 rounded-lg"
              >
                {editingProduct ? uiText('Enregistrer les modifications') : uiText('Enregistrer le produit')}
              </button>
            </div>
          )}

          <div className="space-y-1.5">
            {filteredProducts.map(p => (
              <div key={p.id} className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex justify-between items-start gap-2">
                <div>
                  <p className="font-extrabold text-slate-800">{uiText(p.nom_commercial)} ({uiText(p.categorie)})</p>
                  <p className="text-[11px] text-slate-600">
                    {uiText("Substance :")} {uiText(p.substance_active)} {uiText("• Viande :")} {p.delai_viande_jours !== undefined ? `${p.delai_viande_jours} ${isAr ? 'يوم' : 'j'}` : uiText('Inconnu')} {uiText("• Lait :")} {p.delai_lait_jours !== undefined ? `${p.delai_lait_jours} ${isAr ? 'يوم' : 'j'}` : uiText('Inconnu')}
                  </p>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProduct(p);
                      setProdName(p.nom_commercial);
                      setProdSub(p.substance_active);
                      setProdCat(p.categorie);
                      setProdMeatDays(p.delai_viande_jours !== undefined ? String(p.delai_viande_jours) : '');
                      setProdMilkDays(p.delai_lait_jours !== undefined ? String(p.delai_lait_jours) : '');
                      setProdSource(p.source_delais || '');
                      setShowAddProduct(true);
                    }}
                    className="bg-blue-50 text-blue-700 px-2 py-1 rounded-lg font-bold text-[10px]"
                  >
                    {uiText("Modifier")}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(isAr ? `أرشفة ${p.nom_commercial} مع حفظ التدخلات السابقة؟` : `Archiver « ${uiText(p.nom_commercial)} » ? Les actes passés seront conservés.`)) return;
                      await archiveVetProductAtomic(p.id, true);
                      await loadAll();
                    }}
                    className="bg-slate-200 text-slate-700 px-2 py-1 rounded-lg font-bold text-[10px]"
                  >
                    {uiText("Archiver")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Enregistrer un acte (commence avec 0 animal sélectionné, type aligné au produit, sans MOUAFKI prérempli) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-sm">
          <h2 className="font-extrabold uppercase text-slate-700">
            {uiText("Enregistrer un acte vétérinaire / Vaccination")}
          </h2>
          <div className="grid grid-cols-2 gap-2">
            <select value={actStatus} onChange={e => setActStatus(e.target.value as any)} className="border rounded-lg p-2 font-bold bg-white">
              <option value="realise">{uiText("Acte RÉALISÉ")}</option>
              <option value="prevu">{uiText("Acte PRÉVU")}</option>
            </select>
            <select value={actType} onChange={e => setActType(e.target.value as any)} className="border rounded-lg p-2 font-bold bg-white">
              <option value="vaccin">{uiText("Vaccin")}</option>
              <option value="traitement">{uiText("Traitement")}</option>
              <option value="deparasitage">{uiText("Déparasitage")}</option>
              <option value="consultation">{uiText("Consultation")}</option>
            </select>
          </div>
          <select
            value={actProdId}
            onChange={e => {
              setActProdId(e.target.value);
              const found = products.find(p => p.id === e.target.value);
              if (found) {
                setActProdName(found.nom_commercial);
                setActType(mapProductCategoryToActType(found.categorie));
              }
            }}
            className="w-full border rounded-lg p-2 bg-white font-semibold"
          >
            <option value="">{uiText("Choisir produit du catalogue (aligne automatiquement le type d'acte)")}</option>
            {products.filter(p => !p.archive).map(p => (
              <option key={p.id} value={p.id}>{uiText(p.nom_commercial)} ({uiText(p.categorie)})</option>
            ))}
          </select>
          <input value={actProdName} onChange={e => setActProdName(e.target.value)} placeholder={uiText("Nom produit / acte *")} className="w-full border rounded-lg p-2" />
          <div className="grid grid-cols-2 gap-2">
            <input value={actDose} onChange={e => setActDose(e.target.value)} placeholder={uiText("Dose administrée (ex: 2 mL)")} className="border rounded-lg p-2" />
            <input value={actPrescriber} onChange={e => setActPrescriber(e.target.value)} placeholder={uiText("Vétérinaire prescripteur")} className="border rounded-lg p-2" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold text-slate-500">{uiText("Date réelle de visite / acte")}</label>
              <input type="date" value={actDateReelle} onChange={e => setActDateReelle(e.target.value)} className="w-full border rounded-lg p-2 font-bold" />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500">{uiText("Date de rappel (laisser vide si inconnue)")}</label>
              <input type="date" value={actDateRappel} onChange={e => setActDateRappel(e.target.value)} className="w-full border rounded-lg p-2 font-bold" />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-extrabold text-slate-700">
                {uiText("Animaux sélectionnés :")} {actAnimalIds.length} {uiText("(démarre à 0)")}
              </span>
              <div className="flex gap-1.5">
                {lots.map(l => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setActAnimalIds(prev => Array.from(new Set([...prev, ...l.animal_ids])))}
                    className="bg-purple-50 text-purple-800 border border-purple-200 px-2 py-0.5 rounded text-[10px] font-bold"
                  >
                    + {l.nom}
                  </button>
                ))}
                {actAnimalIds.length > 0 && (
                  <button type="button" onClick={() => setActAnimalIds([])} className="text-[10px] font-bold text-rose-700 underline">
                    {uiText("Vider")}
                  </button>
                )}
              </div>
            </div>
            <div className="max-h-32 overflow-y-auto space-y-1">
              {livingAnimals.map(a => (
                <label key={a.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={actAnimalIds.includes(a.id)}
                    onChange={() =>
                      setActAnimalIds(prev =>
                        prev.includes(a.id) ? prev.filter(x => x !== a.id) : [...prev, a.id]
                      )
                    }
                  />
                  <span className="font-bold">{getAnimalDisplayTag(a)}</span>
                  <span className="text-slate-500">({a.race})</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              if (actAnimalIds.length === 0) {
                return alert(isAr ? 'اختر حيوانًا واحدًا على الأقل.' : 'Sélectionnez au moins un animal avant de valider.');
              }
              // Vérifier la présence des animaux pour un acte ancien (date antérieure à aujourd'hui)
              if (actDateReelle && actDateReelle < today) {
                const uncertain = actAnimalIds.filter(id => {
                  const a = animals.find(x => x.id === id);
                  const arrival = (a?.date_naissance || a?.date_arrivee || '').slice(0, 10);
                  return !arrival || arrival > actDateReelle;
                });
                if (uncertain.length > 0) {
                  const ok = window.confirm(
                    `⚠️ Présence incertaine le ${actDateReelle} pour ${uncertain.length} animal(aux) (arrivée postérieure ou date inconnue). Confirmez-vous cet acte ancien ?`
                  );
                  if (!ok) return;
                }
              }
              try {
                await recordVetInterventionAtomic({
                  animalIds: actAnimalIds,
                  statutActe: actStatus,
                  typeActe: actType,
                  produitId: actProdId || undefined,
                  produitNom: actProdName,
                  doseAdministree: actDose || undefined,
                  prescripteur: actPrescriber || undefined,
                  datePrevue: actStatus === 'prevu' ? actDateReelle || undefined : undefined,
                  dateReelle: actStatus === 'realise' ? actDateReelle || undefined : undefined,
                  dateRappel: actDateRappel || undefined
                });
                alert(isAr ? `تم تسجيل التدخل لعدد ${actAnimalIds.length} من الحيوانات.` : `Acte enregistré pour ${actAnimalIds.length} animal(aux) !`);
                setActProdName('');
                setActDose('');
                setActDateRappel('');
                setActAnimalIds([]);
                await loadAll();
                onDataChanged?.();
              } catch (err: any) {
                alert(err?.message || 'Erreur lors de l’enregistrement.');
              }
            }}
            className="w-full bg-[#2C5E43] text-white font-bold py-2.5 rounded-xl"
          >
            {uiText("Enregistrer l'acte (")}{actAnimalIds.length} {uiText("animal")}{!isAr && actAnimalIds.length > 1 ? 'ux' : ''})
          </button>
        </div>
      </div>
    );
  }

  // === ONGLET 4 : MÉMOIRE SANITAIRE FERME MALEK & DOSSIER PARTAGEABLE ===
  const selectedShareAnimal = animals.find(a => a.id === shareAnimalId);
  const antecedents = selectedShareAnimal
    ? exploreGenealogicalHealthAntecedents(selectedShareAnimal.id, animals, cases, issues)
    : null;
  const withdrawalInfo =
    selectedShareAnimal && selectedShareAnimal.statut !== 'decede' && !selectedShareAnimal.est_mort_ne
      ? checkWithdrawalBeforeSale(selectedShareAnimal.id, interventions)
      : null;

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3 shadow-sm">
        <div className="flex justify-between items-center gap-2">
          <h2 className="font-extrabold uppercase text-slate-700">
            {uiText("Tableau de bord — Mémoire Sanitaire Ferme Malek")}
          </h2>
          <select value={memLotFilter} onChange={e => setMemLotFilter(e.target.value)} className="border rounded-lg p-1.5 bg-white font-bold">
            <option value="all">{uiText("Tout le cheptel")}</option>
            {lots.map(l => (
              <option key={l.id} value={String(l.id)}>{l.nom}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-slate-50 rounded-xl p-2.5">
            <p className="text-[10px] text-slate-500 font-bold">{uiText("Animaux distincts touchés")}</p>
            <p className="text-lg font-black text-slate-800">
              <bdi dir="ltr">{memoryStats.distinctAffectedAnimals} / {memoryStats.denominatorAnimals}</bdi>
            </p>
            <p className="text-[11px] font-extrabold text-[#2C5E43]">
              {memoryStats.affectedRatePct !== null ? `${memoryStats.affectedRatePct} %` : 'N/D'}
            </p>
          </div>
          <div className="bg-emerald-50 rounded-xl p-2.5">
            <p className="text-[10px] text-emerald-700 font-bold">{uiText("Vaccinés (distincts)")}</p>
            <p className="text-lg font-black text-emerald-800">{memoryStats.vaccinatedDistinctAnimals}</p>
            <p className="text-[10px] text-slate-500">{uiText("Quarantaine :")} {memoryStats.quarantineCount}</p>
          </div>
          <div className="bg-amber-50 rounded-xl p-2.5">
            <p className="text-[10px] text-amber-800 font-bold">{uiText("Coût sanitaire")}</p>
            <p className="text-base font-black text-amber-900">{memoryStats.totalVetCostDzd} {uiText("DZD")}</p>
            <p className="text-[10px] text-slate-500">{uiText("Rechutes :")} {memoryStats.recurrenceCount}</p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-xl p-2">
          <span className="font-bold text-slate-600">{uiText("Seuil de vigilance configurable (%) :")}</span>
          <input
            type="number"
            min="1"
            max="100"
            value={memThresholdPct}
            onChange={e => setMemThresholdPct(Math.max(1, Math.min(100, parseInt(e.target.value, 10) || 20)))}
            className="w-16 border rounded-lg p-1 text-center font-bold bg-white"
          />
        </div>

        {memoryStats.vigilanceAlertActive && (
          <div className="bg-amber-50 border border-amber-300 text-amber-900 p-2.5 rounded-xl font-bold">
            ⚠️ {memoryStats.vigilanceMessage}
          </div>
        )}
      </div>

      {/* Dossier vétérinaire partageable (option à soumettre au propriétaire) + Antécédents généalogiques */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5 shadow-sm">
        <h2 className="font-extrabold uppercase text-slate-700">
          {uiText("Aperçu de dossier vétérinaire partageable & Antécédents")}
        </h2>
        <select
          value={shareAnimalId}
          onChange={e => {
            const id = e.target.value;
            setShareAnimalId(id);
            const anim = animals.find(a => a.id === id);
            if (anim) {
              setSharePreviewText(
                buildShareableVetDossierPreview({
                  animal: anim,
                  arabic: isAr,
                  cases,
                  interventions,
                  healthRecords,
                  observations,
                  deathRecord: deathRecords.find(d => d.animal_id === anim.id) || null,
                  deathLogs: deathLogs.filter(l => l.animal_id === anim.id)
                })
              );
            } else {
              setSharePreviewText('');
            }
          }}
          className="w-full border rounded-lg p-2 bg-white font-bold"
        >
          <option value="">{uiText("Sélectionner un animal pour générer l'aperçu...")}</option>
          {animals.map(a => (
            <option key={a.id} value={a.id}>{getAnimalDisplayTag(a)} ({a.race})</option>
          ))}
        </select>

        {withdrawalInfo && withdrawalInfo.hasAlert && (
          <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-xl p-2.5 font-bold">
            {uiText("🚫 Alerte délai d'attente avant vente :")} {withdrawalInfo.alerts.join(' ')}
          </div>
        )}

        {antecedents && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
            <p className="font-bold text-slate-700">
              {uiText("Antécédents généalogiques (")}{antecedents.relativesChecked} {uiText("parent(s)/descendant(s)) :")} {antecedents.relatedCasesCount} {uiText("cas sanitaire(s),")} {antecedents.relatedGestationLossesCount} {uiText("perte(s) de gestation.")}
            </p>
            <p className="text-[10px] text-slate-500 italic">{isAr ? 'استعراض وثائقي للسوابق العائلية فقط، دون استنتاج وراثي تلقائي.' : antecedents.disclaimer}</p>
          </div>
        )}

        {sharePreviewText && (
          <div className="space-y-2">
            <pre className="bg-slate-900 text-emerald-100 p-3 rounded-xl text-[11px] whitespace-pre-wrap font-mono">
              {sharePreviewText}
            </pre>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(sharePreviewText);
                  alert(uiText('Aperçu du dossier copié dans le presse-papiers (aucun envoi automatique).'));
                }}
                className="flex-1 bg-[#2C5E43] text-white font-bold py-2 rounded-xl"
              >
                {uiText("Copier l'aperçu (partage manuel)")}
              </button>
              <button
                type="button"
                disabled
                className="flex-1 bg-slate-100 text-slate-400 font-bold py-2 rounded-xl cursor-not-allowed"
                title={uiText("Option soumise à validation du propriétaire — aucun envoi automatique")}
              >
                {uiText("WhatsApp (option à valider)")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
