// src/components/AnimalColorLegend.tsx
import React from 'react';
import { useLanguage } from '../context/LanguageContext';

export const AnimalColorLegend: React.FC = () => {
  const { language } = useLanguage();
  const isAr = language === 'ar';

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
      <span className="inline-flex items-center gap-1 bg-blue-100 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-full">
        <span className="w-2 h-2 rounded-full bg-blue-500"></span>
        {isAr ? '♂ ذكور' : '♂ Mâles'}
      </span>
      <span className="inline-flex items-center gap-1 bg-pink-100 text-pink-800 border border-pink-200 px-2 py-0.5 rounded-full">
        <span className="w-2 h-2 rounded-full bg-pink-500"></span>
        {isAr ? '♀ إناث' : '♀ Femelles'}
      </span>
      <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full">
        {isAr ? 'مولود جديد (0-14ي)' : 'Nouveau-né (0-14j)'}
      </span>
      <span className="inline-flex items-center gap-1 bg-yellow-100 text-yellow-900 border border-yellow-300 px-2 py-0.5 rounded-full">
        {isAr ? 'خروف (15-90ي)' : 'Agneau (15-90j)'}
      </span>
    </div>
  );
};
