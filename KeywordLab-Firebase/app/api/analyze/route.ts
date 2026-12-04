import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/firebase/access';
import { db } from '@/lib/firebase/admin';
import { analyzeBasic } from '@/lib/naver';
import { cacheGet, cacheSet } from '@/lib/keyword-cache';
import type { SearchResult } from '@/lib/keyword';
export const runtime='nodejs';
export const maxDuration=60;
const KST_DATE=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export async function POST(req:NextRequest){
  const access=await getAccess(req);
  if(!access)return NextResponse.json({error:'승인된 로그인 계정만 사용할 수 있습니다.'},{status:401});
  let keyword='';
  try {const body=await req.json();keyword=String(body.keyword||'').trim().replace(/\s+/g,' ');}
  catch {return NextResponse.json({error:'요청 형식 오류'},{status:400});}
  if(!keyword||keyword.length>50)return NextResponse.json({error:'1~50자의 키워드를 입력하세요.'},{status:400});
  let used:number|null=null;
  if(!access.isAdmin){
    const ref=db().collection('users').doc(access.uid).collection('daily_usage').doc(KST_DATE());
    try {
      used=await db().runTransaction(async tx=>{
        const snap=await tx.get(ref);const count=Number(snap.data()?.used||0);
        if(count>=15)return -1;
        tx.set(ref,{used:count+1,updatedAt:new Date().toISOString()},{merge:true});
        return count+1;
      });
    }catch{return NextResponse.json({error:'사용량 확인에 실패했습니다.'},{status:503});}
    if(used===-1)return NextResponse.json({error:'오늘의 검색 15회를 모두 사용했습니다. 한국시간 자정에 초기화됩니다.',limitReached:true},{status:429});
  }
  try {
    const cached=await cacheGet<SearchResult>(keyword,'basic');
    const result=cached?{...cached.data,keyword,searchedAt:new Date().toISOString(),cache:{basicHit:true,basicCachedAt:cached.cachedAt}}:await analyzeBasic(keyword);
    const historyRef=db().collection('users').doc(access.uid).collection('history').doc();
    // 캐시와 검색 기록을 동시에 저장. 이 단계는 게시글/트렌드 추가 분석보다 빠릅니다.
    const writes: Promise<unknown>[]=[historyRef.set({keyword,result,created_at:new Date().toISOString()})];
    if(!cached && result.warnings.length===0)writes.push(cacheSet(keyword,'basic',result));
    const saved=await Promise.allSettled(writes);
    const historyId=saved[0].status==='fulfilled'?historyRef.id:null;
    if(!historyId)result.warnings.push('검색 기록 저장에 실패해 추가 분석을 시작하지 못했습니다.');
    return NextResponse.json({result,historyId,quota:{used}},
      {headers:{'Cache-Control':'private, no-store'}});
  }catch(err){
    // 기존 정책 유지: 외부 API 실패도 일반 사용자 1회 차감됩니다.
    return NextResponse.json({error:err instanceof Error?err.message:'네이버 API 조회 실패',quota:{used}},{status:502});
  }
}
