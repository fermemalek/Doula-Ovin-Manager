import { uiText } from '../utils/uiText';
import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Search,
  ChevronRight,
  HeartPulse,
  ShieldCheck,
  AlertTriangle,
  Stethoscope,
  Syringe
} from 'lucide-react';
import { db, type Animal, type HealthRecord, type HealthStatus } from '../db';
import { useLanguage } from '../context/LanguageContext';
import { SheepHealthPage } from './SheepHealthPage';
import { getAnimalDisplayTag } from '../utils/earTag';
import { VetKnowledgeHub, type VetHubTab } from './VetKnowledgeHub';
import { DeceasedRegistryView } from './DeceasedRegistryView';
import { getAnimalVisualTheme } from '../utils/animalColors';
import { AnimalColorLegend } from '../components/AnimalColorLegend';

interface VetSpaceViewProps {
  onBack: () => void;
}

export const VetSpaceView: React.FC<VetSpaceViewProps> = ({ onBack }) => {
  const { t, language, isRtl } = useLanguage();

  const [animals, setAnimals] = useState<Animal[]>([]);
  const [recordsByAnimal, setRecordsByAnimal] = useState<Record<string, HealthRecord[]>>({});
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | HealthStatus>('all');
  const [selectedAnimal, setSelectedAnimal] = useState<Animal | null>(null);
  const [activeSection, setActiveSection] = useState<'cheptel' | 'decedes' | VetHubTab>('cheptel');

  const loadVetData = useCallback(async () => {
    setLoading(true);
    try {
      const [allAnimals, allRecords] = await Promise.all([
        db.animals.toArray(),
        db.health_records.toArray()
      ]);

      // Group records by animal_id sorted newest first
      const grouped: Record<string, HealthRecord[]> = {};
      for (const rec of allRecords) {
        if (!grouped[rec.animal_id]) grouped[rec.animal_id] = [];
        grouped[rec.animal_id].push(rec);
      }
      Object.values(grouped).forEach(list =>
        list.sort((a, b) => b.date_intervention.localeCompare(a.date_intervention))
      );

      // Sort animals: malade & en_traitement & quarantaine first, then sain
      const priority: Record<HealthStatus, number> = {
        malade: 0,
        quarantaine: 1,
        en_traitement: 2,
        sain: 3
      };
      allAnimals.sort((a, b) => {
        const pa = priority[a.etat_sante || 'sain'];
        const pb = priority[b.etat_sante || 'sain'];
        if (pa !== pb) return pa - pb;
        return a.id.localeCompare(b.id);
      });

      setAnimals(allAnimals);
      setRecordsByAnimal(grouped);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVetData();
  }, [loadVetData]);

  // If a sheep is selected, render its dedicated individual Health Status page
  if (selectedAnimal) {
    return (
      <SheepHealthPage
        animal={selectedAnimal}
        onBack={() => {
          setSelectedAnimal(null);
          loadVetData();
        }}
        onAnimalUpdated={updated => {
          setSelectedAnimal(updated);
          setAnimals(prev => prev.map(a => (a.id === updated.id ? updated : a)));
        }}
      />
    );
  }

  // Counts (cheptel vivant uniquement)
  const livingAnimals = animals.filter(a => a.statut !== 'decede' && a.statut !== 'restitue' && a.statut !== 'vendu');
  const totalCount = livingAnimals.length;
  const sainCount = livingAnimals.filter(a => (a.etat_sante || 'sain') === 'sain').length;
  const maladeCount = livingAnimals.filter(a => a.etat_sante === 'malade').length;
  const traitementCount = livingAnimals.filter(
    a => a.etat_sante === 'en_traitement' || a.etat_sante === 'quarantaine'
  ).length;

  // Filter animals
  const filteredAnimals = animals.filter(a => {
    const currentStatus: HealthStatus = a.etat_sante || 'sain';
    if (statusFilter !== 'all' && currentStatus !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTag = getAnimalDisplayTag(a).toLowerCase().includes(q);
      const matchId = a.id.toLowerCase().includes(q);
      const matchRace = (a.race || '').toLowerCase().includes(q);
      const matchNotes = (a.notes_sante || '').toLowerCase().includes(q);
      return matchTag || matchId || matchRace || matchNotes;
    }
    return true;
  });

  const getStatusBadge = (s: HealthStatus) => {
    switch (s) {
      case 'malade':
        return {
          label: t('vet_status_malade'),
          cls: 'bg-red-100 text-red-700 border-red-200',
          icon: <AlertTriangle className="w-3 h-3" />
        };
      case 'en_traitement':
        return {
          label: t('vet_status_en_traitement'),
          cls: 'bg-amber-100 text-amber-800 border-amber-200',
          icon: <Stethoscope className="w-3 h-3" />
        };
      case 'quarantaine':
        return {
          label: t('vet_status_quarantaine'),
          cls: 'bg-purple-100 text-purple-800 border-purple-200',
          icon: <HeartPulse className="w-3 h-3" />
        };
      default:
        return {
          label: t('vet_status_sain'),
          cls: 'bg-emerald-100 text-emerald-700 border-emerald-200',
          icon: <ShieldCheck className="w-3 h-3" />
        };
    }
  };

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
          <div>
            <h1 className="text-lg font-extrabold tracking-wide flex items-center gap-2">
              <HeartPulse className="w-5 h-5" />
              {t('vet_title')}
            </h1>
            <p className="text-xs text-green-100">{t('vet_subtitle')}</p>
          </div>
        </div>

        {/* Navigation Espace Vétérinaire & Bibliothèques */}
        <div className="grid grid-cols-6 gap-1 mt-3 bg-white/15 p-1 rounded-xl text-[9px] font-extrabold">
          {(
            [
              ['cheptel', language === 'ar' ? 'القطيع' : 'Cheptel'],
              ['decedes', language === 'ar' ? 'النفوق' : 'Décédés'],
              ['maladies', language === 'ar' ? 'الأمراض' : 'Maladies'],
              ['declarer', language === 'ar' ? 'الإبلاغ' : 'Déclarer'],
              ['produits', language === 'ar' ? 'المنتجات' : 'Produits'],
              ['memoire', language === 'ar' ? 'السجل' : 'Mémoire']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSection(id)}
              className={`py-1.5 rounded-lg transition-colors ${
                activeSection === id ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-white/90 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="p-4 space-y-4">
        {activeSection === 'decedes' ? (
          <DeceasedRegistryView onUpdated={() => void loadVetData()} />
        ) : activeSection !== 'cheptel' ? (
          <VetKnowledgeHub activeTab={activeSection} onDataChanged={() => void loadVetData()} />
        ) : (
        <>
        {/* KPI Filter Cards */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`rounded-2xl p-2.5 text-center border transition-all ${
              statusFilter === 'all'
                ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                : 'bg-white text-slate-700 border-slate-100'
            }`}
          >
            <span className="text-[10px] font-bold uppercase block opacity-75">
              {t('vet_filter_all')}
            </span>
            <span className="text-xl font-black">{totalCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'sain' ? 'all' : 'sain')}
            className={`rounded-2xl p-2.5 text-center border transition-all ${
              statusFilter === 'sain'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-white text-emerald-700 border-emerald-100'
            }`}
          >
            <span className="text-[10px] font-bold uppercase block opacity-80">
              {t('vet_status_sain')}
            </span>
            <span className="text-xl font-black">{sainCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'malade' ? 'all' : 'malade')}
            className={`rounded-2xl p-2.5 text-center border transition-all ${
              statusFilter === 'malade'
                ? 'bg-red-600 text-white border-red-600 shadow-sm'
                : 'bg-white text-red-700 border-red-100'
            }`}
          >
            <span className="text-[10px] font-bold uppercase block opacity-80">
              {t('vet_status_malade')}
            </span>
            <span className="text-xl font-black">{maladeCount}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === 'en_traitement' ? 'all' : 'en_traitement')
            }
            className={`rounded-2xl p-2.5 text-center border transition-all ${
              statusFilter === 'en_traitement'
                ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                : 'bg-white text-amber-700 border-amber-100'
            }`}
          >
            <span className="text-[10px] font-bold uppercase block opacity-80 truncate">
              {t('vet_status_en_traitement')}
            </span>
            <span className="text-xl font-black">{traitementCount}</span>
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search
            className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 ${
              isRtl ? 'right-3.5' : 'left-3.5'
            }`}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={t('vet_search_placeholder')}
            className={`w-full bg-white border border-slate-200 rounded-xl py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43] ${
              isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'
            }`}
          />
        </div>

        {/* Sheep List */}
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-400">
            {language === 'ar' ? 'جارٍ التحميل...' : 'Chargement du troupeau...'}
          </div>
        ) : animals.length === 0 ? (
          <div className="bg-white border border-slate-100 rounded-2xl p-8 text-center space-y-2 text-slate-400">
            <HeartPulse className="w-12 h-12 mx-auto opacity-30" />
            <p className="font-bold text-slate-600">{t('vet_no_animals')}</p>
            <p className="text-xs">{t('vet_no_animals_desc')}</p>
          </div>
        ) : filteredAnimals.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            {t('vet_no_match')}
          </div>
        ) : (
          <div className="space-y-2.5">
            <AnimalColorLegend />
            {filteredAnimals.map(animal => {
              const healthStatus: HealthStatus = animal.etat_sante || 'sain';
              const badge = getStatusBadge(healthStatus);
              const theme = getAnimalVisualTheme(animal);
              const recs = recordsByAnimal[animal.id] || [];
              const lastRec = recs[0];

              return (
                <button
                  key={animal.id}
                  type="button"
                  onClick={() => setSelectedAnimal(animal)}
                  className={`w-full text-left p-4 rounded-2xl shadow-sm border border-slate-200 hover:border-[#2C5E43]/50 active:scale-[0.99] transition-all flex items-center justify-between gap-3 ${theme.cardClass}`}
                >
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-slate-800 text-sm">
                        {getAnimalDisplayTag(animal)}
                      </span>
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${theme.badgeClass}`}>
                        {language === 'ar' ? theme.labelAr : theme.labelFr}
                      </span>
                      {theme.ageBadge && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${theme.ageBadge.badgeClass}`}>
                          {language === 'ar' ? theme.ageBadge.labelAr : theme.ageBadge.labelFr}
                        </span>
                      )}
                      {animal.statut === 'decede' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full border bg-slate-200 text-slate-700 border-slate-300">
                          {uiText("Décédé")}
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${badge.cls}`}
                        >
                          {badge.icon}
                          {badge.label}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-500">
                      {animal.race || 'Race N/C'} •{' '}
                      {animal.sexe === 'male'
                        ? language === 'ar' ? 'ذكر' : 'Mâle'
                        : language === 'ar' ? 'أنثى' : 'Femelle'}{' '}
                      • {animal.poids_initial} {uiText("kg")}
                    </p>

                    {lastRec && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Syringe className="w-3 h-3 text-[#2C5E43] flex-shrink-0" />
                        <span className="truncate">
                          {t('vet_last_care')}: <strong className="text-slate-700">{lastRec.produit}</strong> ({lastRec.date_intervention})
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {recs.length > 0 && (
                      <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                        {recs.length} {t('vet_care_count')}
                      </span>
                    )}
                    <ChevronRight
                      className="w-5 h-5 text-slate-400"
                      style={{ transform: isRtl ? 'scaleX(-1)' : 'none' }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
        </>
        )}
      </div>
    </div>
  );
};
