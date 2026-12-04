'use client';
import { useEffect, useRef, useState } from 'react';
import { Megaphone, Sparkles } from 'lucide-react';

const adsenseClient=process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
const adsenseSlot=process.env.NEXT_PUBLIC_ADSENSE_SLOT_SIDEBAR;

// Coupang Partners > 링크 생성 > 다이나믹 배너 > 배너 만들기.
// The public banner ID / tracking code come from Coupang's own generated snippet.
const bannerId=(process.env.NEXT_PUBLIC_COUPANG_BANNER_ID||'1062300').trim();
const trackingCode=(process.env.NEXT_PUBLIC_COUPANG_TRACKING_CODE||'AF6192673').trim();
function dimension(raw:string|undefined,fallback:number,min:number,max:number){
  const value=Number(raw);
  return Number.isInteger(value)&&value>=min&&value<=max?value:fallback;
}
const bannerWidth=dimension(process.env.NEXT_PUBLIC_COUPANG_BANNER_WIDTH,200,120,1000);
const bannerHeight=dimension(process.env.NEXT_PUBLIC_COUPANG_BANNER_HEIGHT,400,120,1200);
const hasCoupangBanner=/^[0-9]{1,15}$/.test(bannerId)&&/^[a-zA-Z0-9_-]{4,40}$/.test(trackingCode);

const partnerInput=process.env.NEXT_PUBLIC_PARTNER_URL?.trim()||'';
const partnerTitle=process.env.NEXT_PUBLIC_PARTNER_TITLE?.trim()||'추천 상품 살펴보기';
const partnerUrl=(()=>{
  try{const url=new URL(partnerInput);return url.protocol==='https:'?url:null;}
  catch{return null;}
})();
const coupangLink=Boolean(partnerUrl&&/(^|\.)(coupang\.com|coupa\.ng)$/.test(partnerUrl.hostname));

declare global {
  interface Window {
    adsbygoogle?: Record<string,unknown>[];
    PartnersCoupang?: {G?: new (options:Record<string,string|number>)=>unknown};
  }
}

const COUPANG_SCRIPT='https://ads-partners.coupang.com/g.js';
let coupangScriptPromise:Promise<void>|null=null;
function loadCoupangScript(){
  if(typeof window.PartnersCoupang?.G==='function')return Promise.resolve();
  if(coupangScriptPromise)return coupangScriptPromise;
  coupangScriptPromise=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=COUPANG_SCRIPT;
    script.async=true;
    script.onload=()=>{
      if(typeof window.PartnersCoupang?.G==='function')resolve();
      else {coupangScriptPromise=null;reject(new Error('쿠팡 배너 로더 초기화 실패'));}
    };
    script.onerror=()=>{
      coupangScriptPromise=null;
      script.remove();
      reject(new Error('쿠팡 배너 스크립트를 불러오지 못했습니다.'));
    };
    document.head.appendChild(script);
  });
  return coupangScriptPromise;
}

function CoupangDynamicUnit(){
  const mount=useRef<HTMLDivElement>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let cancelled=false;
    const container=mount.current;
    if(!container||!hasCoupangBanner)return;
    setError(false);
    void loadCoupangScript().then(()=>{
      if(cancelled||!container.isConnected)return;
      // Coupang's widget inserts its own iframe next to this script.
      // Only validated public identifiers are passed; no arbitrary HTML from visitors.
      const options={
        id:Number(bannerId),template:'carousel',trackingCode,
        width:String(bannerWidth),height:String(bannerHeight),tsource:''
      };
      const widget=document.createElement('script');
      widget.textContent='new PartnersCoupang.G('+JSON.stringify(options)+');';
      container.replaceChildren();
      container.appendChild(widget);
    }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;container.replaceChildren();};
  },[]);
  return <div className="coupang-dynamic-unit">
    <div ref={mount} className="coupang-dynamic-slot" style={{width:bannerWidth,minHeight:bannerHeight}}/>
    {error&&<div className="ad-load-error">배너를 불러오지 못했어요. 광고 차단 설정을 확인해 주세요.</div>}
    <p className="affiliate-disclosure">
      이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.
    </p>
  </div>;
}

function AdsenseUnit(){
  useEffect(()=>{
    if(!adsenseClient||!adsenseSlot)return;
    try{(window.adsbygoogle=window.adsbygoogle||[]).push({});}
    catch(error){console.warn('광고 로딩 대기',error);}
  },[]);
  return <ins className="adsbygoogle" style={{display:'block',minHeight:250}}
    data-ad-client={adsenseClient} data-ad-slot={adsenseSlot}
    data-ad-format="auto" data-full-width-responsive="true"/>;
}
function AffiliateUnit(){
  return <div className="affiliate-card">
    <span className="ad-placeholder-icon"><Megaphone size={21}/></span>
    <strong className="affiliate-title">{partnerTitle}</strong>
    <a className="affiliate-action" href={partnerUrl!.toString()} target="_blank"
      rel="sponsored nofollow noopener noreferrer">제휴 링크 열기</a>
    <small className="affiliate-disclosure">{coupangLink?
      '이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.':
      '이 링크는 제휴 광고로, 구매 또는 이용 시 수수료를 제공받을 수 있습니다.'}</small>
  </div>;
}
export default function AdRail({showAds}:{showAds:boolean}){
  const hasAdsense=Boolean(adsenseClient&&adsenseSlot);
  const hasPartner=Boolean(partnerUrl);
  const active=showAds&&(hasCoupangBanner||hasAdsense||hasPartner);
  return <aside className="ad-rail" aria-label="광고 영역">
    <div className="ad-rail-card">
      <div className="ad-rail-heading"><span>{active?'광고 · AD':'광고 영역'}</span><span className="ad-rail-dot"/></div>
      {showAds&&hasCoupangBanner?<CoupangDynamicUnit/>:
       showAds&&hasAdsense?<AdsenseUnit/>:
       showAds&&hasPartner?<AffiliateUnit/>:
       <div className="ad-placeholder ad-placeholder-idle">
         <span className="ad-placeholder-icon"><Sparkles size={22}/></span>
         <span>쿠팡 다이나믹 배너</span>
         <small>쿠팡 파트너스에서 생성한 배너 ID를 연결하면 상품이 자동 표시됩니다.</small>
       </div>}
    </div>
    {active&&!hasCoupangBanner&&<p className="ad-rail-note">분석 결과와 광고는 별도로 표시됩니다.</p>}
  </aside>;
}
