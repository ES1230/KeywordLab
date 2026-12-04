import { createHash } from 'node:crypto';
import { db } from '@/lib/firebase/admin';
import type { DetailResult, SearchResult } from '@/lib/keyword';

// 공개 검색어 통계만 서버 관리자 SDK로 캐싱합니다. 사용자 기록/인증정보는 절대 캐시에 넣지 않습니다.
const TTL_MS = 3 * 60 * 60 * 1000; // 3시간
const memory = new Map<string,{expiresAt:number;data:unknown;cachedAt:string}>();
const MAX_MEMORY = 160;
type Part = 'basic'|'detail'|'deep';
type CacheEntry<T>={data:T;cachedAt:string};
function docKey(keyword:string){
  const normalized=keyword.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ko-KR');
  return createHash('sha256').update(normalized).digest('hex');
}
function pruneMemory(){
  const now=Date.now();
  for(const [key,value] of memory){if(value.expiresAt<=now)memory.delete(key);}
  while(memory.size>MAX_MEMORY){memory.delete(memory.keys().next().value!);}
}
export async function cacheGet<T extends SearchResult|DetailResult>(keyword:string,part:Part):Promise<CacheEntry<T>|null>{
  const key=docKey(keyword)+':'+part;
  const hit=memory.get(key);
  if(hit&&hit.expiresAt>Date.now()) return {data:hit.data as T,cachedAt:hit.cachedAt};
  if(hit)memory.delete(key);
  try {
    const snap=await db().collection('keyword_cache').doc(docKey(keyword)).get();
    const entry=snap.data()?.[part] as {data?:T;expiresAt?:number;cachedAt?:string}|undefined;
    if(entry?.data && typeof entry.expiresAt==='number' && entry.expiresAt>Date.now()){
      memory.set(key,{data:entry.data,expiresAt:entry.expiresAt,cachedAt:entry.cachedAt||''});
      pruneMemory();
      return {data:entry.data,cachedAt:entry.cachedAt||''};
    }
  } catch { /* 캐시 오류는 실제 검색에 영향을 주지 않습니다. */ }
  return null;
}
export async function cacheSet<T extends SearchResult|DetailResult>(keyword:string,part:Part,data:T):Promise<void>{
  const cachedAt=new Date().toISOString();
  const expiresAt=Date.now()+TTL_MS;
  const key=docKey(keyword)+':'+part;
  memory.set(key,{data,expiresAt,cachedAt});pruneMemory();
  try {
    await db().collection('keyword_cache').doc(docKey(keyword)).set({
      [part]:{data,cachedAt,expiresAt},updatedAt:cachedAt
    },{merge:true});
  } catch { /* 선택적인 성능 최적화이므로 저장 실패시 기능을 유지합니다. */ }
}
