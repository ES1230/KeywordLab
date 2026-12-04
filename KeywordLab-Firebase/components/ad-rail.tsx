'use client';
import { useEffect } from 'react';
import { Megaphone, Sparkles } from 'lucide-react';

const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
const slot = process.env.NEXT_PUBLIC_ADSENSE_SLOT_SIDEBAR;

declare global {
  interface Window { adsbygoogle?: Record<string, unknown>[] }
}

function AdUnit() {
  useEffect(() => {
    if (!client || !slot) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (error) {
      console.warn('광고 로딩 대기', error);
    }
  }, []);
  if (!client || !slot) return (
    <div className="ad-placeholder" role="note">
      <span className="ad-placeholder-icon"><Megaphone size={22}/></span>
      <span>광고가 들어갈 자리</span>
      <small>애드센스 승인 후 이곳에 광고가 표시돼요.</small>
    </div>
  );
  return <ins className="adsbygoogle" style={{display:'block',minHeight:250}}
    data-ad-client={client} data-ad-slot={slot} data-ad-format="auto"
    data-full-width-responsive="true" />;
}

export default function AdRail({showAds}:{showAds:boolean}) {
  return <aside className="ad-rail" aria-label="광고 영역">
    <div className="ad-rail-card">
      <div className="ad-rail-heading"><span>SPONSORED</span><span className="ad-rail-dot" /></div>
      {showAds ? <AdUnit /> : <div className="ad-placeholder ad-placeholder-idle"><span className="ad-placeholder-icon"><Sparkles size={22}/></span><span>키워드 분석 공간</span><small>검색하면 광고 영역도 함께 표시됩니다.</small></div>}
    </div>
    <p className="ad-rail-note">분석 결과와 광고는 별도로 표시됩니다.</p>
  </aside>;
}
