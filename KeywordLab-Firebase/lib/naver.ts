import { createHmac } from 'node:crypto';
import type { DetailResult, Related, SearchResult, TrendPoint } from '@/lib/keyword';

const AD_ROOT = 'https://api.searchad.naver.com';
const HUB = 'https://naverapihub.apigw.ntruss.com';
const adParams = ['NAVER_AD_CUSTOMER_ID','NAVER_AD_API_KEY','NAVER_AD_SECRET_KEY','NAVER_API_HUB_CLIENT_ID','NAVER_API_HUB_CLIENT_SECRET'] as const;
function requireConfig() {
  for (const key of adParams) if (!process.env[key]) throw new Error(`${key} 환경변수가 설정되지 않았습니다.`);
}
function norm(s: string) { return s.replace(/\s+/g,'').toLowerCase(); }
function volume(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && !v.includes('<')) {
    const n = Number(v.replace(/,/g, '')); return Number.isFinite(n) ? n : null;
  }
  return null;
}
async function jsonRequest(url: string, init: RequestInit, label: string) {
  const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`${label} HTTP ${res.status} (API 등록/인증/사용량 확인)`);
  return res.json();
}
function hubHeaders() { return {
  'X-NCP-APIGW-API-KEY-ID': process.env.NAVER_API_HUB_CLIENT_ID!,
  'X-NCP-APIGW-API-KEY': process.env.NAVER_API_HUB_CLIENT_SECRET!
}; }
async function getAdRows(keyword: string): Promise<Record<string, unknown>[]> {
  const path = '/keywordstool';
  const timestamp = `${Date.now()}`;
  const signature = createHmac('sha256', process.env.NAVER_AD_SECRET_KEY!)
    .update(`${timestamp}.GET.${path}`).digest('base64');
  const qs = new URLSearchParams({ hintKeywords: norm(keyword), showDetail:'1' });
  const data = await jsonRequest(`${AD_ROOT}${path}?${qs}`, {headers:{
    'X-Timestamp': timestamp, 'X-API-KEY': process.env.NAVER_AD_API_KEY!,
    'X-Customer': process.env.NAVER_AD_CUSTOMER_ID!, 'X-Signature': signature
  }},'검색광고');
  if (!Array.isArray(data.keywordList)) throw new Error('검색광고 응답에 연관 키워드가 없습니다.');
  return data.keywordList;
}
interface BlogItem { title?:string; link?:string; description?:string; postdate?:string }
interface BlogData { total:number; items:BlogItem[] }
async function getBlogs(keyword: string, display=5, start=1, sort='sim'): Promise<BlogData> {
  const q = new URLSearchParams({query:keyword, display:String(display), start:String(start), sort, format:'json'});
  const data = await jsonRequest(`${HUB}/search/v1/blog?${q}`, {headers:hubHeaders()},'블로그 검색');
  if (typeof data.total !== 'number' || !Array.isArray(data.items)) throw new Error('블로그 검색 결과 형식이 올바르지 않습니다.');
  return data;
}
/** NAVER Search API returns total indexed cafe search results, NOT monthly publication counts. */
async function getCafeTotal(keyword: string): Promise<number> {
  const q = new URLSearchParams({query:keyword, display:'1', start:'1', sort:'sim', format:'json'});
  const data = await jsonRequest(`${HUB}/search/v1/cafearticle?${q}`, {headers:hubHeaders()}, '카페 검색');
  if (typeof data.total !== 'number' || !Number.isFinite(data.total)) {
    throw new Error('카페 검색 결과 형식이 올바르지 않습니다.');
  }
  return data.total;
}
function kstDate(d: Date) { return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(d); }
function utcDate(value: string) { return new Date(`${value}T00:00:00+09:00`); }
function dateOffset(day: string, offset: number) {
  return kstDate(new Date(utcDate(day).getTime() + offset*86400000));
}
async function recentBlogs(keyword: string, pages: number) {
  const today = kstDate(new Date());
  const since = dateOffset(today,-29).replaceAll('-','');
  const end = today.replaceAll('-','');
  let count=0, scanned=0, capped=false, finished=false;
  const seen = new Set<string>();
  for (let start=1; start<=1+(pages-1)*100; start+=100) {
    const { items, total } = await getBlogs(keyword,100,start,'date');
    let foundOld=false;
    for (const item of items) {
      scanned++;
      if (item.link && seen.has(item.link)) continue;
      if (item.link) seen.add(item.link);
      const pd = item.postdate || '';
      if (/^\d{8}$/.test(pd)) {
        if (pd>=since && pd<=end) count++;
        if (pd<since) foundOld=true;
      }
    }
    if (foundOld || items.length<100 || start+items.length>total) { finished=true; break; }
  }
  capped=!finished && scanned>=pages*100;
  return {count,scanned,capped,limit:pages*100};
}
async function getTrend(keyword:string, unit:'month'|'date', startDate:string, endDate:string) {
  const data = await jsonRequest(`${HUB}/search-trend/v1/search`, {
    method:'POST', headers:{...hubHeaders(), 'Content-Type':'application/json'},
    body:JSON.stringify({startDate,endDate,timeUnit:unit,keywordGroups:[{groupName:keyword,keywords:[keyword]}]})
  },'검색어 트렌드');
  return (data.results?.[0]?.data || []) as {period:string;ratio:number}[];
}
async function trends(keyword: string) {
  const today=kstDate(new Date());
  const startMonth=dateOffset(today,-365);
  const [month,daily]=await Promise.all([
    getTrend(keyword,'month',startMonth,today),
    getTrend(keyword,'date',dateOffset(today,-55),today)
  ]);
  const monthly:TrendPoint[]=month.map(row=>({label:row.period.slice(0,7),value:Math.round(row.ratio*10)/10}));
  const totals=Array(7).fill(0) as number[], counts=Array(7).fill(0) as number[];
  for(const row of daily){
    const day=new Date(`${row.period}T12:00:00+09:00`).getUTCDay();
    const index=(day+6)%7; totals[index]+=row.ratio; counts[index]++;
  }
  const weekday=['월','화','수','목','금','토','일'].map((label,i)=>({label,value:counts[i]?Math.round((totals[i]/counts[i])*10)/10:0}));
  return {monthly,weekday};
}
function relevance(text: string, input: string): number {
  const a=norm(text), b=norm(input);
  if(a===b) return 100;
  if(a.includes(b)) return 90;
  const tokens=input.trim().split(/\s+/).filter(x=>x.length>1);
  const hits=tokens.filter(t=>a.includes(norm(t))).length;
  return hits===tokens.length && hits>0?75:hits?40+(hits/tokens.length)*20:0;
}

/** 검색광고 키워드 도구의 연관어. 네이버 검색창 실시간 자동완성과는 다른 데이터입니다. */
export async function suggestRelatedKeywords(query: string): Promise<{keyword: string; total: number | null}[]> {
  for (const key of ['NAVER_AD_CUSTOMER_ID','NAVER_AD_API_KEY','NAVER_AD_SECRET_KEY']) {
    if (!process.env[key]) throw new Error('검색광고 API 설정이 필요합니다.');
  }
  const rows=await getAdRows(query);
  const normalized=norm(query);
  const found=new Map<string,{keyword:string;total:number|null;rank:number}>();
  for(const row of rows){
    const keyword=String(row.relKeyword||'').trim();
    const normalizedWord=norm(keyword);
    if(!keyword||!normalizedWord.includes(normalized)) continue;
    const pc=volume(row.monthlyPcQcCnt), mobile=volume(row.monthlyMobileQcCnt);
    const total=pc!==null&&mobile!==null?pc+mobile:null;
    if(!found.has(normalizedWord))found.set(normalizedWord,{keyword,total,
      rank:normalizedWord===normalized?0:normalizedWord.startsWith(normalized)?1:2});
  }
  return [...found.values()].sort((a,b)=>a.rank-b.rank||(b.total||0)-(a.total||0))
    .slice(0,8).map(({keyword,total})=>({keyword,total}));
}

/** 기본 결과는 별도로 먼저 응답해, 오래 걸리는 게시글 확인과 트렌드를 기다리지 않습니다. */
export async function analyzeBasic(keyword:string):Promise<SearchResult> {
  requireConfig();
  const warnings: string[]=[];
  const [ads,blog,cafe]=await Promise.allSettled([
    getAdRows(keyword),getBlogs(keyword),getCafeTotal(keyword)
  ]);
  if(ads.status==='rejected' && blog.status==='rejected' && cafe.status==='rejected') {
    throw new Error('검색광고·블로그·카페 조회에 모두 실패했습니다. API 설정을 확인하세요.');
  }
  if(ads.status==='rejected') warnings.push(`검색광고: ${String(ads.reason?.message||'조회 실패')}`);
  if(blog.status==='rejected') warnings.push(`블로그: ${String(blog.reason?.message||'조회 실패')}`);
  if(cafe.status==='rejected') warnings.push(`카페: ${String(cafe.reason?.message||'조회 실패')}`);
  const rows=ads.status==='fulfilled'?ads.value:[];
  const related:Related[]=rows.map(row=>{
    const pc=volume(row.monthlyPcQcCnt), mobile=volume(row.monthlyMobileQcCnt);
    return {keyword:String(row.relKeyword||''),pc,mobile,total:pc!==null&&mobile!==null?pc+mobile:null,
      adCompetition:String(row.compIdx||'-'),relevance:relevance(String(row.relKeyword||''),keyword)};
  }).filter(row=>row.keyword && row.relevance>0)
    .sort((a,b)=>b.relevance-a.relevance || (b.total||0)-(a.total||0)).slice(0,40);
  const exact=rows.find(row=>norm(String(row.relKeyword||''))===norm(keyword));
  const pc=exact?volume(exact.monthlyPcQcCnt):null;
  const mobile=exact?volume(exact.monthlyMobileQcCnt):null;
  const total=pc!==null&&mobile!==null?pc+mobile:null;
  const blogData=blog.status==='fulfilled'?blog.value:null;
  return {
    keyword,
    summary:{pc,mobile,total,blogTotal:blogData?.total??null,
      cafeTotal:cafe.status==='fulfilled'?cafe.value:null,
      recentCount:null,recentCapped:false,recentScanned:0,recentLimit:300,
      adCompetition:exact?String(exact.compIdx||'-'):'-',recentRatio:null},
    related,
    posts:(blogData?.items||[]).slice(0,5).map(item=>({
      title:String(item.title||'').replace(/<[^>]*>/g,''),
      link:item.link||'',
      description:String(item.description||'').replace(/<[^>]*>/g,''),
      postdate:item.postdate||''
    })),
    trend:{monthly:[],weekday:[]},detailStatus:'pending',detailMode:'quick',
    searchedAt:new Date().toISOString(),warnings
  };
}

/** 추가 분석: 일반 최대 300개, 명시적으로 요청한 정밀 분석만 최대 1000개. */
export async function analyzeDetails(keyword:string, mode:'quick'|'deep'='quick'):Promise<DetailResult> {
  requireConfig();
  const pages=mode==='deep'?10:3;
  const [recent,trend]=await Promise.allSettled([recentBlogs(keyword,pages),trends(keyword)]);
  const warnings:string[]=[];
  if(recent.status==='rejected') warnings.push('최근 30일 블로그 확인에 실패했습니다.');
  if(trend.status==='rejected') warnings.push('검색 트렌드 조회에 실패했습니다.');
  return {
    recent:recent.status==='fulfilled'?recent.value:null,
    trend:trend.status==='fulfilled'?trend.value:{monthly:[],weekday:[],error:'검색어 트렌드 조회 실패'},
    mode,status:recent.status==='fulfilled'&&trend.status==='fulfilled'?'ready':'partial',warnings
  };
}

export function mergeDetails(result:SearchResult, extra:DetailResult):SearchResult {
  const recent=extra.recent;
  const total=result.summary.total;
  return {
    ...result,
    summary:{
      ...result.summary,
      recentCount:recent?.count??null,
      recentCapped:recent?.capped??false,
      recentScanned:recent?.scanned??0,
      recentLimit:recent?.limit??(extra.mode==='deep'?1000:300),
      recentRatio:total!==null&&total>0&&recent?Math.round(recent.count/total*1000)/10:null
    },
    trend:extra.trend,detailStatus:extra.status,detailMode:extra.mode,
    warnings:[...result.warnings.filter(w=>!w.startsWith('추가 분석:')),...extra.warnings.map(w=>'추가 분석: '+w)]
  };
}
