import { uiText } from './utils/uiText';
import { groupLots } from './quarantine';
// src/StatsView.tsx
import React, { useState, useEffect } from 'react';
import { ArrowLeft, BarChart3, Users, HeartPulse, Coins, Scale, Download, Upload, AlertTriangle } from 'lucide-react';
import {
  db,
  type Animal,
  type Lot,
  type FeedingPlan,
  type HealthRecord,
  type GestationRecord,
  type MiseBasRecord,
  type IssueGestationRecord
} from './db';
import { useLanguage } from './context/LanguageContext';
import { computeReproductiveKPIs } from './utils/reproductiveStats';
import { evaluateCollectiveLossVigilance } from './utils/gestationOutcomes';
import { downloadBackupJsonFile, restoreFullDatabaseBackup, validateBackup } from './utils/backupRestore';
import { APP_VERSION } from './utils/appVersion';

interface StatsViewProps {
  onBack: () => void;
}

export const StatsView: React.FC<StatsViewProps> = ({ onBack }) => {
  const { language, isRtl } = useLanguage();
  const isAr = language === 'ar';

  const [animals, setAnimals] = useState<Animal[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [plans, setPlans] = useState<FeedingPlan[]>([]);
  const [healthRecords, setHealthRecords] = useState<HealthRecord[]>([]);
  const [gestations, setGestations] = useState<GestationRecord[]>([]);
  const [misesBas, setMisesBas] = useState<MiseBasRecord[]>([]);
  const [issues, setIssues] = useState<IssueGestationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [a, l, p, h, g, mb, iss] = await Promise.all([
          db.animals.toArray(),
          groupLots(),
          db.feeding_plans.toArray(),
          db.health_records.toArray(),
          db.gestations.toArray(),
          db.mises_bas.toArray(),
          db.issues_gestation.toArray()
        ]);
        const lotIds = new Set(l.map(item => item.id));
        setAnimals(a);
        setLots(l);
        setPlans(p.filter(plan => lotIds.has(plan.lot_id)));
        setHealthRecords(h);
        setGestations(g);
        setMisesBas(mb);
        setIssues(iss);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const livingAnimals = animals.filter(a => a.statut !== 'decede' && a.statut !== 'restitue' && a.statut !== 'vendu');
  const deceasedCount = animals.length - livingAnimals.length;
  const total = livingAnimals.length;
  const males = livingAnimals.filter(a => a.sexe === 'male').length;
  const femelles = livingAnimals.filter(a => a.sexe === 'femelle').length;
  const achats = livingAnimals.filter(a => a.origine === 'achat').length;
  const naissances = livingAnimals.filter(a => a.origine === 'naissance').length;

  const enStock = livingAnimals.filter(a => a.statut === 'stock').length;
  const enEngraissement = livingAnimals.filter(a => a.statut === 'engraissement').length;
  const enReproduction = livingAnimals.filter(a => a.statut === 'reproduction').length;

  const sains = livingAnimals.filter(a => (a.etat_sante || 'sain') === 'sain').length;
  const malades = livingAnimals.filter(a => a.etat_sante === 'malade').length;
  const enTraitement = livingAnimals.filter(
    a => a.etat_sante === 'en_traitement' || a.etat_sante === 'quarantaine'
  ).length;

  const avgWeight =
    total > 0
      ? livingAnimals.reduce((sum, a) => sum + (a.poids_initial || 0), 0) / total
      : 0;

  const totalPurchaseCost = animals.reduce((sum, a) => sum + (a.prix_achat || 0), 0);
  const totalVetCost = healthRecords.reduce((sum, r) => sum + (r.cout_dzd || 0), 0);

  const lotMap = new Map(lots.map(l => [l.id, l]));
  let totalDailyFeedCost = 0;
  let totalFedAnimals = 0;
  for (const plan of plans) {
    if (plan.cout_journalier_lot !== undefined && plan.cout_journalier_lot > 0) {
      const n = lotMap.get(plan.lot_id)?.effectif_N ?? 0;
      totalDailyFeedCost += plan.cout_journalier_lot * n / (plan.effectif_N || n || 1);
      totalFedAnimals += n;
    }
  }
  const avgDailyFeedCostPerAnimal =
    totalFedAnimals > 0 ? totalDailyFeedCost / totalFedAnimals : null;

  const reproKPIs = computeReproductiveKPIs({
    misesBas,
    agneaux: animals.filter(a => a.origine === 'naissance'),
    gestations,
    issues
  });
  const vigilance = evaluateCollectiveLossVigilance(issues);

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const total = validateBackup(parsed);
      if (!window.confirm(`Remplacer toutes les données locales par ${total} lignes dont ${parsed.tables.animals.length} animaux ?`)) return;
      const res = await restoreFullDatabaseBackup(parsed);
      alert(`Sauvegarde restaurée avec succès (${res.restoredRows} enregistrements sur ${res.restoredTables} tables).`);
      window.location.reload();
    } catch (err: any) {
      alert(err?.message || 'Erreur lors de la restauration de la sauvegarde.');
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-16">
      <header className="bg-[#2C5E43] text-white p-4 pt-5 sticky top-0 z-20 shadow-md">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="bg-white/20 hover:bg-white/30 p-2 rounded-full transition-colors active:scale-95"
            aria-label={uiText("Retour")}
          >
            <ArrowLeft
              className="w-5 h-5"
              style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }}
            />
          </button>
          <div>
            <h1 className="text-lg font-extrabold flex items-center gap-2">
              <BarChart3 className="w-5 h-5" />
              {isAr ? 'إحصائيات القطيع' : 'Statistiques du Troupeau'}
            </h1>
            <p className="text-xs text-green-100">
              {isAr ? 'ملخص فوري للبيانات المسجلة' : 'Synthèse en temps réel de vos données'}
            </p>
          </div>
        </div>
      </header>

      <div className="p-4 space-y-4 max-w-2xl mx-auto">
        {loading ? (
          <p className="text-center text-sm text-slate-400 py-16">{uiText("Chargement...")}</p>
        ) : animals.length === 0 ? (
          <div className="bg-white border border-slate-100 rounded-2xl p-8 text-center space-y-2 text-slate-400">
            <BarChart3 className="w-12 h-12 mx-auto opacity-30" />
            <p className="font-bold text-slate-600">
              {isAr ? 'لا توجد بيانات بعد' : 'Aucune donnée statistique pour le moment'}
            </p>
            <p className="text-xs">
              {isAr
                ? 'أضف أول حيوان لحساب الإحصائيات تلقائياً.'
                : 'Enregistrez vos premiers animaux pour voir les statistiques apparaître ici.'}
            </p>
          </div>
        ) : (
          <>
            {/* Effectifs */}
            <section className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#2C5E43]" />
                {isAr ? 'توزيع القطيع' : 'Effectifs & Répartition'}
              </h2>
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Vivants")}</p>
                  <p className="text-2xl font-black text-slate-800">{total}</p>
                </div>
                <div className="bg-blue-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-blue-500 uppercase">{uiText("Mâles")}</p>
                  <p className="text-2xl font-black text-blue-700">{males}</p>
                </div>
                <div className="bg-pink-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-pink-500 uppercase">{uiText("Femelles")}</p>
                  <p className="text-2xl font-black text-pink-700">{femelles}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs pt-1">
                <div className="flex justify-between bg-slate-50 px-3 py-2 rounded-xl">
                  <span className="text-slate-500">{uiText("Achats")}</span>
                  <span className="font-bold text-slate-800">{achats}</span>
                </div>
                <div className="flex justify-between bg-slate-50 px-3 py-2 rounded-xl">
                  <span className="text-slate-500">{uiText("Naissances")}</span>
                  <span className="font-bold text-slate-800">{naissances}</span>
                </div>
                <div className="flex justify-between bg-slate-50 px-3 py-2 rounded-xl">
                  <span className="text-slate-500">{uiText("Réserve (Stock)")}</span>
                  <span className="font-bold text-slate-800">{enStock}</span>
                </div>
                <div className="flex justify-between bg-slate-50 px-3 py-2 rounded-xl">
                  <span className="text-slate-500">{uiText("Lots actifs")}</span>
                  <span className="font-bold text-slate-800">{lots.length}</span>
                </div>
                <div className="flex justify-between bg-slate-50 px-3 py-2 rounded-xl">
                  <span className="text-slate-500">{uiText("Engraissement")}</span>
                  <span className="font-bold text-slate-800">{enEngraissement}</span>
                </div>
                <div className="flex justify-between bg-slate-50 px-3 py-2 rounded-xl">
                  <span className="text-slate-500">{uiText("Reproduction")}</span>
                  <span className="font-bold text-slate-800">{enReproduction}</span>
                </div>
                {deceasedCount > 0 && (
                  <div className="flex justify-between bg-slate-200/70 px-3 py-2 rounded-xl col-span-2">
                    <span className="text-slate-600 font-semibold">{uiText("Décédés (hors cheptel vivant)")}</span>
                    <span className="font-extrabold text-slate-800">{deceasedCount}</span>
                  </div>
                )}
              </div>
            </section>

            {/* Santé */}
            <section className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-[#2C5E43]" />
                {isAr ? 'الحالة الصحية' : 'Bilan Sanitaire'}
              </h2>
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="bg-emerald-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-emerald-600 uppercase">{uiText("Sains")}</p>
                  <p className="text-2xl font-black text-emerald-700">{sains}</p>
                </div>
                <div className="bg-amber-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-amber-600 uppercase">{uiText("Traitement")}</p>
                  <p className="text-2xl font-black text-amber-700">{enTraitement}</p>
                </div>
                <div className="bg-red-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-red-600 uppercase">{uiText("Malades")}</p>
                  <p className="text-2xl font-black text-red-700">{malades}</p>
                </div>
              </div>
              <p className="text-xs text-slate-500 text-center">
                {healthRecords.length} {uiText("intervention")}{!isAr && healthRecords.length > 1 ? 's' : ''} {uiText("vétérinaire")}{!isAr && healthRecords.length > 1 ? 's' : ''} {uiText("enregistrée")}{!isAr && healthRecords.length > 1 ? 's' : ''}
              </p>
            </section>

            {/* Poids & Économie */}
            <section className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#2C5E43]" />
                {isAr ? 'الوزن والتكاليف' : 'Poids & Indicateurs Économiques'}
              </h2>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between items-center bg-slate-50 px-3.5 py-2.5 rounded-xl">
                  <span className="text-slate-600 flex items-center gap-2">
                    <Scale className="w-4 h-4 text-slate-400" />
                    {uiText("Poids moyen initial")}
                  </span>
                  <span className="font-extrabold text-slate-800">{avgWeight.toFixed(1)} {uiText("kg")}</span>
                </div>
                <div className="flex justify-between items-center bg-slate-50 px-3.5 py-2.5 rounded-xl">
                  <span className="text-slate-600">{uiText("Total achats enregistrés")}</span>
                  <span className="font-extrabold text-slate-800">
                    {totalPurchaseCost.toLocaleString('fr-FR')} {uiText("DZD")}
                  </span>
                </div>
                {totalVetCost > 0 && (
                  <div className="flex justify-between items-center bg-slate-50 px-3.5 py-2.5 rounded-xl">
                    <span className="text-slate-600">{uiText("Dépenses vétérinaires")}</span>
                    <span className="font-extrabold text-slate-800">
                      {totalVetCost.toLocaleString('fr-FR')} {uiText("DZD")}
                    </span>
                  </div>
                )}
                {avgDailyFeedCostPerAnimal !== null && (
                  <div className="flex justify-between items-center bg-emerald-50 border border-emerald-100 px-3.5 py-2.5 rounded-xl">
                    <span className="text-emerald-800 font-semibold">
                      {uiText("Coût concentré / animal / jour")}
                    </span>
                    <span className="font-black text-emerald-700">
                      {avgDailyFeedCostPerAnimal.toFixed(2)} {uiText("DZD")}
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Reproduction & Surveillance Collective */}
            <section className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                {isAr ? 'مؤشرات التكاثر' : 'Indicateurs de Reproduction'}
              </h2>

              {vigilance.alertActive && (
                <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3 text-xs font-bold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600" />
                  <span>{vigilance.message}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Prolificité")}</p>
                  <p className="text-lg font-black text-slate-800">
                    {reproKPIs.prolificite !== null ? `${reproKPIs.prolificite} agn./MB` : 'N/D'}
                  </p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Mises bas multiples")}</p>
                  <p className="text-lg font-black text-slate-800">
                    {reproKPIs.tauxMultiplesPct !== null ? `${reproKPIs.tauxMultiplesPct} %` : 'N/D'}
                  </p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Mortinatalité")}</p>
                  <p className="text-lg font-black text-slate-800">
                    {reproKPIs.mortinatalitePct !== null ? `${reproKPIs.mortinatalitePct} %` : 'N/D'}
                  </p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Mortalité avant sevrage")}</p>
                  <p className="text-lg font-black text-slate-800">
                    {reproKPIs.mortaliteAvantSevragePct !== null
                      ? `${reproKPIs.mortaliteAvantSevragePct} %`
                      : 'N/D'}
                  </p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Intervalle mises bas")}</p>
                  <p className="text-lg font-black text-slate-800">
                    {reproKPIs.intervalleMoyenMisesBasJours !== null
                      ? `${reproKPIs.intervalleMoyenMisesBasJours} j`
                      : 'N/D'}
                  </p>
                </div>
                <div className="bg-slate-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{uiText("Pertes de gestation")}</p>
                  <p className="text-lg font-black text-slate-800">
                    {reproKPIs.tauxPertesGestationPct !== null
                      ? `${reproKPIs.tauxPertesGestationPct} %`
                      : 'N/D'}
                  </p>
                </div>
              </div>
              <p className="text-[10px] text-slate-400">
                {uiText("N/D = données insuffisantes (aucune division par zéro). Pertes confirmées (30 j) :")} {vigilance.confirmedCount} {uiText("• Suspectées :")} {vigilance.suspectedCount}.
              </p>
            </section>

            {/* Sauvegarde & Restauration complète */}
            <section className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                {isAr ? 'النسخ الاحتياطي والاستعادة' : 'Sauvegarde & Restauration locale (JSON)'}
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void downloadBackupJsonFile(APP_VERSION)}
                  className="bg-[#2C5E43] text-white text-xs font-bold py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  {uiText("Exporter sauvegarde")}
                </button>
                <label className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {uiText("Restaurer fichier")}
                  <input type="file" accept="application/json,.json" onChange={handleRestoreFile} className="hidden" />
                </label>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
