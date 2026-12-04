import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/firebase/access';
import { suggestRelatedKeywords } from '@/lib/naver';

export const runtime='nodejs';
export const maxDuration=20;
const cache=new Map<string,{expiresAt:number;items:{keyword:string;total:number|null}[]}>();
const recent=new Map<string,number>();
const TTL=30*60*1000;
const RATE=1100;

export async function GET(req:NextRequest) {
  const access=await getAccess(req);
  if(!access)return NextResponse.json({error:'로그인이 필요합니다.'},{status:401});
  const query=(new URL(req.url).searchParams.get('q')||'').trim().replace(/\s+/g,' ');
  if(query.length<2 || query.length>40)return NextResponse.json({items:[]});
  const key=query.normalize('NFKC').toLocaleLowerCase('ko-KR');
  const cached=cache.get(key);
  if(cached && cached.expiresAt>Date.now())return NextResponse.json({items:cached.items,kind:'related'});
  if((recent.get(access.uid)||0)+RATE>Date.now())return NextResponse.json({items:[],throttled:true},{status:429});
  recent.set(access.uid,Date.now());
  // 서버리스 인스턴스별 메모리 캐시/간이 속도 제한입니다. 과도한 호출은 별도 게이트웨이 제한을 적용하세요.
  if(cache.size>200){for(const [k,v] of cache)if(v.expiresAt<Date.now())cache.delete(k);}
  if(cache.size>230)cache.clear();
  if(recent.size>1000)recent.clear();
  try {
    const items=await suggestRelatedKeywords(query);
    cache.set(key,{expiresAt:Date.now()+TTL,items});
    return NextResponse.json({items,kind:'related'},{headers:{'Cache-Control':'private, no-store'}});
  }catch{return NextResponse.json({items:[],error:'추천어를 가져오지 못했습니다.'},{status:502});}
}
