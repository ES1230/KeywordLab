'use client';
import { useEffect } from 'react';
import { Megaphone, Sparkles } from 'lucide-react';

const client=process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
const slot=process.env.NEXT_PUBLIC_ADSENSE_SLOT_SIDEBAR;
const partnerInput=process.env.NEXT_PUBLIC_PARTNER_URL?.trim()||'';
const partnerTitle=process.env.NEXT_PUBLIC_PARTNER_TITLE?.trim()||'추천 상품 살펴보기';
const partnerUrl=(()=>{
  try{const url=new URL(partnerInput);return url.protocol==='https:'?url:null;}
  catch{return null;}
})();
const coupang=Boolean(partnerUrl&&/(^|\.)(coupang\.com|coupa\.ng)$/.test(partnerUrl.hostname));
declare global { interface Window { adsbygoogle?: Record<string,unknown>[] } }

function AdUnit(){
  useEffect(()=>{
    if(!client||!slot)return;
    try{(window.adsbygoogle=window.adsbygoogle||[]).push({});}
    catch(error){console.warn('광고 로딩 대기',error);}
  },[]);
  return <ins className="adsbygoogle" style={{display:'block',minHeight:250}}
    data-ad-client={client} data-ad-slot={slot} data-ad-format="auto" data-full-width-responsive="true"/>;
}
function AffiliateUnit(){
  return <div className="affiliate-card">
    <span className="ad-placeholder-icon"><Megaphone size={21}/></span>
    <strong className="affiliate-title">{partnerTitle}</strong>
    <a className="affiliate-action" href={partnerUrl!.toString()} target="_blank"
      rel="sponsored nofollow noopener noreferrer">제휴 링크 열기</a>
    <small className="affiliate-disclosure">{coupang?
      '이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.':
      '이 링크는 제휴 광고로, 구매 또는 이용 시 수수료를 제공받을 수 있습니다.'}</small>
  </div>;
}
export default function AdRail({showAds}:{showAds:boolean}){
  const hasAds=Boolean(client&&slot);
  const hasPartner=Boolean(partnerUrl);
  const active=showAds&&(hasAds||hasPartner);
  return <aside className="ad-rail" aria-label="광고 영역">
    <div className="ad-rail-card">
      <div className="ad-rail-heading"><span>{active?'Advertisements':'광고 영역'}</span><span className="ad-rail-dot"/></div>
      {showAds&&hasAds?<AdUnit/>:showAds&&hasPartner?<AffiliateUnit/>:
        <div className="ad-placeholder ad-placeholder-idle">
          <span className="ad-placeholder-icon"><Sparkles size={22}/></span>
          <span>광고 공간</span>
          <small>아직 광고가 설정되지 않았어요.</small>
        </div>}
    </div>
    {active&&<p className="ad-rail-note">분석 결과와 광고는 별도로 표시됩니다.</p>}
  </aside>;
}
