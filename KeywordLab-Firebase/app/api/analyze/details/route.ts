import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/firebase/access';
import { db } from '@/lib/firebase/admin';
import { analyzeDetails, mergeDetails } from '@/lib/naver';
import { cacheGet, cacheSet } from '@/lib/keyword-cache';
import type { DetailResult, SearchResult } from '@/lib/keyword';
export const runtime='nodejs';
export const maxDuration=60;
export async function POST(req:NextRequest){
  const access=await getAccess(req);
  if(!access)return NextResponse.json({error:'승인된 로그인 계정만 사용할 수 있습니다.'},{status:401});
  let historyId='',deep=false;
  try {const body=await req.json();historyId=String(body.historyId||'');deep=body.deep===true;}
  catch{return NextResponse.json({error:'요청 형식 오류'},{status:400});}
  if(!/^[a-zA-Z0-9_-]{1,150}$/.test(historyId))return NextResponse.json({error:'잘못된 검색 기록 ID'},{status:400});
  // 사용자 UID 아래에 속한 실제 검색 기록만 상세 분석 가능 (횟수 제한 우회 방지)
  const ref=db().collection('users').doc(access.uid).collection('history').doc(historyId);
  try {
    const snapshot=await ref.get();
    if(!snapshot.exists)return NextResponse.json({error:'검색 기록을 찾을 수 없습니다.'},{status:404});
    const entry=snapshot.data();
    const keyword=String(entry?.keyword||'');
    const initial=entry?.result as SearchResult|undefined;
    if(!initial||!keyword)return NextResponse.json({error:'결과가 없는 검색 기록입니다.'},{status:400});
    if(initial.detailStatus==='ready' && (!deep||initial.detailMode==='deep')){
      return NextResponse.json({result:initial,historyId,cached:true},
        {headers:{'Cache-Control':'private, no-store'}});
    }
    const part=deep?'deep':'detail';
    const cached=await cacheGet<DetailResult>(keyword,part);
    const extra=cached?.data??await analyzeDetails(keyword,deep?'deep':'quick');
    const updated=mergeDetails(initial,extra);
    updated.cache={...initial.cache,basicHit:initial.cache?.basicHit??false,detailHit:Boolean(cached)};
    const jobs: Promise<unknown>[]=[ref.update({result:updated})];
    // 모두 실패한 결과는 캐시에 저장하지 않아 재시도 기회를 남깁니다.
    if(!cached && extra.status==='ready'){
      jobs.push(cacheSet(keyword,part,extra));
    }
    const saved=await Promise.allSettled(jobs);
    if(saved[0].status==='rejected')updated.warnings.push('상세 결과 기록 저장에 실패했습니다.');
    return NextResponse.json({result:updated,historyId,cached:Boolean(cached)},
      {headers:{'Cache-Control':'private, no-store'}});
  }catch{
    return NextResponse.json({error:'추가 분석 중 문제가 발생했습니다. 다시 시도할 수 있습니다.'},{status:502});
  }
}
