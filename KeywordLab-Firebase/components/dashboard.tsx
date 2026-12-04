'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { firebaseAuth, apiFetch } from '@/lib/firebase/client';
import { signOut } from 'firebase/auth';
import type { SearchResult, Related } from '@/lib/keyword';
import { AreaChart,Area,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis,BarChart,Bar } from 'recharts';
import BloggerInsights from '@/components/blogger-insights';
import { Search,ChartNoAxesCombined,History,LogOut,Download,ShieldCheck,ArrowUpDown,Trash2,LoaderCircle,Menu,Info,Monitor,Smartphone,Sigma,BookOpen,ChevronDown,ChevronRight } from 'lucide-react';

type Entry = {id:string;keyword:string;created_at:string;result:SearchResult};
type Tab='analyze'|'history';
type Suggestion={keyword:string;total:number|null};
const fmt=(v:number|null|undefined)=>v===null||v===undefined?'—':v.toLocaleString('ko-KR');
const chartColor='#2563eb';
function toKstDay(value:string){
  const date=new Date(value);
  if(Number.isNaN(date.getTime()))return 'unknown';
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
function dateHeading(value:string){
  if(value==='unknown')return '날짜 확인 불가';
  const date=new Date(value+'T12:00:00+09:00');
  const weekday=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',weekday:'short'}).format(date);
  const [year,month,day]=value.split('-');
  return year+'년 '+Number(month)+'월 '+Number(day)+'일 ('+weekday+')';
}
function exportCSV(filename:string,headers:string[],rows:(string|number|null|undefined)[][]){
  const cell=(s:unknown)=>'"'+String(s??'').replace(/"/g,'""')+'"';
  const text='\ufeff'+[headers,...rows].map(r=>r.map(cell).join(',')).join('\r\n');
  const href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8;'}));
  const a=document.createElement('a');a.href=href;a.download=filename;a.click();URL.revokeObjectURL(href);
}
function PanelTitle({children,sub,action}:{children:React.ReactNode;sub?:string;action?:React.ReactNode}){return <div className="panel-title"><div><h2>{children}</h2>{sub&&<p>{sub}</p>}</div>{action}</div>;}
function Counter({icon,label,value}:{icon:React.ReactNode;label:string;value:number|null|undefined}){
  return <div className="counter"><span className="counter-icon" aria-hidden="true">{icon}</span><strong>{fmt(value)}</strong><span className="counter-label">{label}</span></div>;
}

export default function Dashboard({email,admin}:{email:string;admin:boolean}){
  const [tab,setTab]=useState<Tab>('analyze');
  const [keyword,setKeyword]=useState('');
  const [suggestions,setSuggestions]=useState<Suggestion[]>([]);
  const [suggestOpen,setSuggestOpen]=useState(false);
  const [suggestBusy,setSuggestBusy]=useState(false);
  const [suggestActive,setSuggestActive]=useState(-1);
  const [inputFocused,setInputFocused]=useState(false);
  const [data,setData]=useState<SearchResult|null>(null);
  const [history,setHistory]=useState<Entry[]>([]);
  const [selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [loadingDetails,setLoadingDetails]=useState(false);
  const [detailError,setDetailError]=useState('');
  const activeRecordRef=useRef('');
  const [error,setError]=useState('');
  const [used,setUsed]=useState(0);
  const [sort,setSort]=useState<'relevance'|'total'|'keyword'>('relevance');
  const [filter,setFilter]=useState('');
  const [volumeRange,setVolumeRange]=useState<'all'|'100'|'1000'|'10000'>('all');
  const [mobileOpen,setMobileOpen]=useState(false);
  const [loadingHistory,setLoadingHistory]=useState(true);
  const [loadingMore,setLoadingMore]=useState(false);
  const [historyHasMore,setHistoryHasMore]=useState(false);
  const historyCursor=useRef('');
  const [historyQuery,setHistoryQuery]=useState('');
  const [historyRange,setHistoryRange]=useState<'all'|'today'|'7'|'30'>('all');
  const [historyExactDate,setHistoryExactDate]=useState('');
  const [dayVisibility,setDayVisibility]=useState<Record<string,boolean>>({});
  const [historyError,setHistoryError]=useState('');
  const loadHistory=useCallback(async(append=false)=>{
    if(append)setLoadingMore(true);else setLoadingHistory(true);
    setHistoryError('');
    try{
      const before=append?historyCursor.current:'';
      const r=await apiFetch('/api/history'+(before?'?before='+encodeURIComponent(before):''));
      if(!r.ok){if(r.status===401)window.location.assign('/');throw Error('검색 기록을 불러오지 못했습니다.');}
      const payload=await r.json() as {history?:Entry[];used?:number;hasMore?:boolean;nextCursor?:string|null};
      const incoming=payload.history||[];
      setHistory(previous=>append?[...previous,...incoming.filter(h=>!previous.some(p=>p.id===h.id))]:incoming);
      historyCursor.current=payload.nextCursor||'';
      setHistoryHasMore(Boolean(payload.hasMore));
      if(payload.used!==undefined)setUsed(payload.used);
    }catch(e){setHistoryError(e instanceof Error?e.message:'검색 기록 조회 실패');}
    finally{if(append)setLoadingMore(false);else setLoadingHistory(false);}
  },[]);
  useEffect(()=>{void loadHistory();},[loadHistory]);
  // 700ms 디바운스 + 인증된 서버 API. 조회 횟수 15회와 별도로 작동합니다.
  useEffect(()=>{
    const q=keyword.trim();
    if(!inputFocused||q.length<2||busy){setSuggestions([]);setSuggestOpen(false);setSuggestBusy(false);return;}
    let cancelled=false;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      setSuggestBusy(true);
      try{
        const res=await apiFetch('/api/suggest?q='+encodeURIComponent(q),{signal:controller.signal});
        if(!res.ok)throw new Error('추천어 조회 실패');
        const json=await res.json() as {items?:Suggestion[]};
        if(!cancelled){setSuggestions(json.items||[]);setSuggestActive(-1);setSuggestOpen(Boolean(json.items?.length));}
      }catch{if(!cancelled){setSuggestions([]);setSuggestOpen(false);}}
      finally{if(!cancelled)setSuggestBusy(false);}
    },700);
    return ()=>{cancelled=true;clearTimeout(timer);controller.abort();};
  },[keyword,inputFocused,busy]);
  function selectSuggestion(item:Suggestion){
    setKeyword(item.keyword);setSuggestOpen(false);setInputFocused(false);
    setSuggestions([]);void analyze(undefined,item.keyword);
  }
  function handleKeywordKeyDown(e:React.KeyboardEvent<HTMLInputElement>){
    if(e.key==='Escape'){setSuggestOpen(false);return;}
    if(!suggestOpen||!suggestions.length)return;
    if(e.key==='ArrowDown'){e.preventDefault();setSuggestActive(n=>(n+1)%suggestions.length);}
    if(e.key==='ArrowUp'){e.preventDefault();setSuggestActive(n=>n<=0?suggestions.length-1:n-1);}
    if(e.key==='Enter'&&suggestActive>=0){e.preventDefault();selectSuggestion(suggestions[suggestActive]);}
  }
  async function loadDetails(historyId:string,deep=false){
    if(!historyId)return;
    setLoadingDetails(true);setDetailError('');
    try {
      const res=await apiFetch('/api/analyze/details',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({historyId,deep})
      });
      const payload=await res.json();
      if(!res.ok)throw Error(payload.error||'추가 분석 실패');
      const updated=payload.result as SearchResult;
      setHistory(existing=>existing.map(h=>h.id===historyId?{...h,result:updated}:h));
      if(activeRecordRef.current===historyId)setData(updated);
    }catch(e){
      if(activeRecordRef.current===historyId)setDetailError(e instanceof Error?e.message:'추가 분석에 실패했습니다.');
    }finally{
      if(activeRecordRef.current===historyId)setLoadingDetails(false);
    }
  }
  async function analyze(event?:React.FormEvent, override?:string){
    event?.preventDefault();const q=(override??keyword).trim();if(!q||busy)return;
    activeRecordRef.current='';setLoadingDetails(false);setDetailError('');setSuggestOpen(false);setInputFocused(false);
    setBusy(true);setError('');setKeyword(q);
    try {
      const r=await apiFetch('/api/analyze',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({keyword:q})
      });
      const response=await r.json();
      if(response.quota?.used!==undefined&&response.quota.used!==null)setUsed(response.quota.used);
      if(!r.ok)throw Error(response.error||'조회 실패');
      const historyId=String(response.historyId||'');
      activeRecordRef.current=historyId;
      setData(response.result);setTab('analyze');setFilter('');setSort('relevance');setVolumeRange('all');
      // 기본 검색 결과를 즉시 보여주고, 아래 작업은 화면 로딩을 막지 않습니다.
      setBusy(false);
      if(historyId)void loadDetails(historyId);
      else setDetailError('검색 기록을 저장하지 못해 추가 분석을 시작할 수 없습니다.');
      void loadHistory();
    }catch(e){
      setError(e instanceof Error?e.message:'검색 실패');
      void loadHistory();
    }finally{setBusy(false);}
  }
  function openEntry(entry:Entry){
    activeRecordRef.current=entry.id;
    setLoadingDetails(false);setDetailError('');
    setData(entry.result);setKeyword(entry.keyword);setTab('analyze');setError('');
    setMobileOpen(false);window.scrollTo(0,0);
    if(entry.result?.detailStatus==='pending')void loadDetails(entry.id);
  }
  async function removeHistory(id?:string){
    if(!confirm(id?'이 검색 기록을 삭제할까요?':'검색 이력을 모두 삭제할까요?'))return;
    const url=id?'/api/history?id='+encodeURIComponent(id):'/api/history';
    const r=await apiFetch(url,{method:'DELETE'});if(r.ok){setSelected(s=>s.filter(x=>x!==id));await loadHistory();}
  }
  function switchTab(next:Tab){
    setTab(next);setMobileOpen(false);window.scrollTo(0,0);
  }
  async function logout(){await signOut(firebaseAuth);window.location.assign('/');}
  const rows=useMemo(()=>{
    let list=[...(data?.related||[])].filter(x=>!filter||x.keyword.toLowerCase().includes(filter.toLowerCase()));
    if(volumeRange!=='all')list=list.filter(x=>x.total!==null && x.total>=Number(volumeRange));
    if(sort==='total')list.sort((a,b)=>(b.total||0)-(a.total||0));
    if(sort==='keyword')list.sort((a,b)=>a.keyword.localeCompare(b.keyword,'ko'));
    return list;
  },[data,sort,filter,volumeRange]);
  const filteredHistory=useMemo(()=>{
    const query=historyQuery.trim().toLocaleLowerCase('ko-KR');
    const today=toKstDay(new Date().toISOString());
    return history.filter(item=>{
      if(query&&!item.keyword.toLocaleLowerCase('ko-KR').includes(query))return false;
      const day=toKstDay(item.created_at);
      if(historyExactDate&&day!==historyExactDate)return false;
      if(!historyExactDate&&historyRange!=='all'){
        const diff=Math.round((Date.parse(today+'T00:00:00Z')-Date.parse(day+'T00:00:00Z'))/86400000);
        if(!Number.isFinite(diff)||diff<0)return false;
        if(historyRange==='today'&&diff!==0)return false;
        if(historyRange==='7'&&diff>=7)return false;
        if(historyRange==='30'&&diff>=30)return false;
      }
      return true;
    });
  },[history,historyQuery,historyRange,historyExactDate]);
  const groupedHistory=useMemo(()=>{
    const groups:{date:string;items:Entry[]}[]=[];
    for(const item of filteredHistory){
      const day=toKstDay(item.created_at);
      const last=groups[groups.length-1];
      if(last&&last.date===day)last.items.push(item);
      else groups.push({date:day,items:[item]});
    }
    return groups;
  },[filteredHistory]);
  const historyHasFilter=Boolean(historyQuery.trim()||historyRange!=='all'||historyExactDate);
  const compare=useMemo(()=>selected.map(id=>history.find(h=>h.id===id)).filter((x):x is Entry=>Boolean(x)),[history,selected]);
  const trend=data?.trend;
  const loadingIcon=busy?<LoaderCircle size={16} className="rotating"/>:<Search size={17}/>;
  return <div className="layout">
    {mobileOpen&&<button className="sidebar-backdrop" aria-label="메뉴 닫기" onClick={()=>setMobileOpen(false)}/>}
    <aside className={'sidebar '+(mobileOpen?'opened':'')}>
      <div className="brand"><div className="brand-icon"><ChartNoAxesCombined size={21}/></div><div><strong>KeywordLab</strong></div></div>
      <button className={'nav-button '+(tab==='analyze'?'selected':'')} onClick={()=>switchTab('analyze')}><Search size={18}/> 키워드 분석</button>
      <button className={'nav-button '+(tab==='history'?'selected':'')} onClick={()=>switchTab('history')}><History size={18}/> 검색 기록 · 비교 <span className="side-count">{history.length}</span></button>
      <div className="side-bottom"><div className="side-user"><ShieldCheck size={17}/><div><strong>{admin?'관리자':'승인 사용자'}</strong><span title={email}>{email}</span></div></div><button className="logout" onClick={logout}><LogOut size={16}/> 로그아웃</button></div>
    </aside>
    <main className="main">
    <div className="workspace-grid">
    <div className="workspace-content">
    {tab==='analyze'?<>
      <div className="page-heading"><div className="heading-title"><button className="mobile-menu" aria-label="메뉴 열기" onClick={()=>setMobileOpen(true)}><Menu size={21}/></button><h1>키워드 분석</h1></div><div className="usage-pill">{admin?'관리자 · 무제한':<>오늘 <b>{used} / 15회</b> 사용</>}</div></div>
      <section className="search-panel"><form className="search-form" onSubmit={e=>analyze(e)}><div className="search-field"><Search size={19}/><input value={keyword} onChange={e=>{setKeyword(e.target.value);setSuggestActive(-1);}} onFocus={()=>setInputFocused(true)} onBlur={()=>{setInputFocused(false);setSuggestOpen(false);}} onKeyDown={handleKeywordKeyDown} placeholder="분석할 키워드를 입력하세요" maxLength={50} aria-label="검색 키워드" aria-expanded={suggestOpen} aria-controls="keyword-suggestion-list" aria-autocomplete="list" role="combobox" autoComplete="off"/>
      {suggestBusy&&<span className="suggest-loading" aria-label="추천어 조회 중"><LoaderCircle size={14} className="rotating"/></span>}
      {suggestOpen&&suggestions.length>0&&<div className="suggest-popover" id="keyword-suggestion-list" role="listbox" aria-label="추천 연관 키워드">
        <div className="suggest-heading">추천 연관 키워드 <span>광고 키워드 도구 기준 · 네이버 자동완성과 다름</span></div>
        {suggestions.map((item,i)=><button type="button" role="option" aria-selected={suggestActive===i} className={'suggest-item '+(suggestActive===i?'active':'')} key={item.keyword} onMouseDown={e=>e.preventDefault()} onClick={()=>selectSuggestion(item)}><Search size={14}/><span>{item.keyword}</span><small>{item.total===null?'':fmt(item.total)+'/월'}</small></button>)}
      </div>}
    </div><button className="primary search-submit" disabled={busy||!keyword.trim()}>{loadingIcon} {busy?'검색량 조회 중':'분석하기'}</button></form></section>
      {error&&<div className="error-box">{error}</div>}
      {!data?<div className="welcome"><span className="welcome-icon"><Search size={22}/></span><strong>분석할 키워드를 입력해 주세요</strong><span>검색 결과가 이곳에 표시됩니다.</span></div>:<>
        <div className="section-row"><h2>키워드 분석 요약 <small>{data.keyword}</small></h2><span className="timestamp">{new Date(data.searchedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</span></div>
        <div className="analysis-status" role="status" aria-live="polite">
          <span className="analysis-status-left">
            {loadingDetails?<LoaderCircle size={15} className="rotating"/>:<span className="status-dot"/>}
            {loadingDetails?'검색량 표시 완료 · 콘텐츠와 트렌드를 추가 분석하는 중':data.detailStatus==='pending'?'기본 검색량 조회 완료':data.detailStatus==='partial'?'기본 분석 완료 · 일부 상세 데이터는 확인되지 않았어요':'분석 완료'}
          </span>
          <span className="analysis-actions">
            {data.cache?.basicHit&&<small title="최근 3시간 이내 분석 정보를 재사용했습니다.">최근 조회 데이터</small>}
            {!loadingDetails && activeRecordRef.current && (data.detailStatus==='partial'||data.detailStatus==='pending')&&
              <button type="button" className="ghost" onClick={()=>void loadDetails(activeRecordRef.current)}>추가 분석 재시도</button>}
          </span>
        </div>
        {detailError&&<div className="warning-box" role="alert">{detailError} {activeRecordRef.current&&<button className="inline-link" onClick={()=>void loadDetails(activeRecordRef.current)}>다시 시도</button>}</div>}
        <div className="insight-grid">
          <section className="panel insight-card"><h3>월간 검색량</h3>
            <div className="counter-grid">
              <Counter icon={<Monitor size={20}/>} label="PC" value={data.summary.pc}/>
              <Counter icon={<Smartphone size={20}/>} label="모바일" value={data.summary.mobile}/>
              <Counter icon={<Sigma size={20}/>} label="전체" value={data.summary.total}/>
            </div>
            <p className="insight-foot">네이버 검색광고 기준 · 월간 추정 검색량</p>
          </section>
          <section className="panel insight-card"><div className="widget-heading"><h3>최근 30일 블로그 확인</h3>{data.detailMode==='quick'&&data.summary.recentCapped&&!loadingDetails&&<button type="button" className="ghost deep-button" onClick={()=>void loadDetails(activeRecordRef.current,true)}>최대 1,000건 확인</button>}</div>
            <div className="counter-grid single-counter">
              <Counter icon={<BookOpen size={20}/>} label="블로그 확인 건수" value={data.summary.recentCount}/>
            </div>
            <p className="insight-foot">
              {loadingDetails||data.detailStatus==='pending'?'추가 분석 중 · 곧 확인 가능한 블로그 발행 건수가 표시됩니다.':
              `최근 검색 결과 ${fmt(data.summary.recentScanned)}건 확인 (최대 ${fmt(data.summary.recentLimit)}건)${data.summary.recentCapped?' · 결과 상한 도달':''}. 전체 월간 발행량이 아닌 확인 건수입니다.`}
              {' '}카페 월간 발행량은 공식 API로 확인할 수 없습니다.
            </p>
          </section>
        </div>
        <div className="content-results"><div><span>블로그 전체 검색 결과수</span><b>{fmt(data.summary.blogTotal)}</b></div><div><span>카페 전체 검색 결과수</span><b>{fmt(data.summary.cafeTotal)}</b></div><div><span>광고 경쟁도</span><b>{data.summary.adCompetition}</b></div></div>
        <BloggerInsights result={data} onAnalyze={next=>void analyze(undefined,next)}/>
        {data.warnings.length>0&&<div className="warning-box">{data.warnings.map((w,i)=><div key={i}>{w}</div>)}</div>}
        <div className="section-row"><h2>검색 트렌드</h2><span className="muted-label">네이버 데이터랩 상대 관심도 · 0~100</span></div>
        <section className="panel trend-panel"><PanelTitle sub="실제 월별 검색 건수가 아닌 상대적인 검색 관심도입니다.">최근 12개월 검색 관심도</PanelTitle><div className="chart-area">{trend?.monthly.length?<ResponsiveContainer width="100%" height="100%"><AreaChart data={trend.monthly} margin={{top:15,right:20,left:-15,bottom:5}}><defs><linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={chartColor} stopOpacity={0.19}/><stop offset="100%" stopColor={chartColor} stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#edf1f6" vertical={false}/><XAxis dataKey="label" tick={{fontSize:11,fill:'#8996a7'}} tickLine={false} axisLine={false}/><YAxis domain={[0,100]} tick={{fontSize:11,fill:'#8996a7'}} tickLine={false} axisLine={false}/><Tooltip formatter={(v)=>[v,'검색 관심도']}/><Area type="monotone" dataKey="value" stroke={chartColor} strokeWidth={2.5} fill="url(#trendFill)" dot={false}/></AreaChart></ResponsiveContainer>:<div className="empty-small">{loadingDetails?'검색 트렌드 분석 중...':'트렌드 데이터가 없어요.'}</div>}</div></section>
        <div className="chart-bottom chart-bottom-single"><section className="panel"><PanelTitle sub="최근 8주 · 요일별 일평균 상대 관심 지수">요일별 검색 경향</PanelTitle><div className="small-chart">{trend?.weekday.length?<ResponsiveContainer width="100%" height="100%"><BarChart data={trend.weekday}><CartesianGrid vertical={false} stroke="#edf1f6"/><XAxis dataKey="label" tick={{fontSize:11}} tickLine={false} axisLine={false}/><YAxis domain={[0,100]} tick={{fontSize:10}} tickLine={false} axisLine={false}/><Tooltip formatter={(v)=>[v,'관심도']}/><Bar dataKey="value" fill="#8395d8" radius={[5,5,0,0]} maxBarSize={34}/></BarChart></ResponsiveContainer>:<div className="empty-small">{loadingDetails?'요일별 데이터를 분석 중입니다.':'조회 데이터 없음'}</div>}</div></section></div>
        <div className="section-row"><h2>연관 키워드 <small>{rows.length}개</small></h2><button className="ghost" onClick={()=>exportCSV('related-keywords.csv',['키워드','PC','모바일','총 검색량','광고 경쟁도'],rows.map(r=>[r.keyword,r.pc,r.mobile,r.total,r.adCompetition]))}><Download size={15}/> CSV 다운로드</button></div>
        <section className="panel"><div className="table-controls"><input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="연관 키워드 필터"/>
          <select aria-label="월간 검색량 필터" value={volumeRange} onChange={e=>setVolumeRange(e.target.value as typeof volumeRange)}>
            <option value="all">모든 검색량</option>
            <option value="100">월 100회 이상</option>
            <option value="1000">월 1,000회 이상</option>
            <option value="10000">월 10,000회 이상</option>
          </select>
          <select aria-label="연관 키워드 정렬" value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="relevance">관련도순</option><option value="total">검색량순</option><option value="keyword">가나다순</option></select></div><div className="table-scroll"><table><thead><tr><th>키워드</th><th>PC</th><th>모바일</th><th>월간 총 검색량</th><th>광고 경쟁도</th><th></th></tr></thead><tbody>{rows.length?rows.map((r:Related,i)=><tr key={`${r.keyword}-${i}`}><td className="keyword-name">{r.keyword}</td><td className="num">{fmt(r.pc)}</td><td className="num">{fmt(r.mobile)}</td><td className="num strong-num">{fmt(r.total)}</td><td>{r.adCompetition}</td><td><button className="inline-link" disabled={busy} onClick={()=>void analyze(undefined,r.keyword)}>분석</button></td></tr>):<tr><td colSpan={6} className="empty-row">API에서 반환한 관련 키워드가 없어요.</td></tr>}</tbody></table></div></section>
        <div className="section-row"><h2>블로그 검색 상위 결과</h2><span className="muted-label">관련도순 최대 5개</span></div>
        <section className="panel posts">{data.posts.length?data.posts.map((p,i)=><a key={i} href={/^https?:\/\//.test(p.link)?p.link:'#'} target="_blank" rel="noopener noreferrer" className="post"><b>{p.title}</b><span>{p.description}</span><small>{p.postdate}</small></a>):<div className="empty-small">조회된 검색 결과가 없습니다.</div>}</section>
        <div className="small-note"><Info size={14}/> 검색량은 검색광고 추정치, 블로그 건수는 최신 검색 결과 중 확인한 게시글 수입니다. 카페 월간 발행량은 제공하지 않습니다. 트렌드는 0~100의 상대 지수입니다.</div>
      </>}
    </>:<>
      <div className="page-heading"><div className="heading-title"><button className="mobile-menu" aria-label="메뉴 열기" onClick={()=>setMobileOpen(true)}><Menu size={21}/></button><h1>검색 기록 · 비교</h1></div><button className="ghost" onClick={()=>void loadHistory()}><History size={16}/> 새로고침</button></div>

      <section className="panel history-panel">
        <PanelTitle sub="날짜별 기록을 펼쳐 보고, 비교할 키워드를 2~8개 선택하세요."
          action={<div className="toolbar">
            <button className="ghost" onClick={()=>exportCSV('my-keyword-history.csv',
              ['키워드','월 검색량','최근 30일 블로그 확인 건수','블로그 전체 검색 결과','카페 전체 검색 결과','검색일'],
              filteredHistory.map(e=>[e.keyword,e.result?.summary?.total,e.result?.summary?.recentCount,e.result?.summary?.blogTotal,e.result?.summary?.cafeTotal,e.created_at]))}>
              <Download size={15}/> 검색 결과 CSV
            </button>
            <button className="danger-text" onClick={()=>void removeHistory()}>이력 전체 삭제</button>
          </div>}>
          내 검색 기록 <span className="count">{history.length}{historyHasMore?'+':''}</span>
        </PanelTitle>
        <div className="history-filters">
          <label className="history-filter-search">
            <Search size={17}/>
            <input type="search" value={historyQuery} onChange={e=>setHistoryQuery(e.target.value)}
              placeholder="저장된 키워드 검색" aria-label="저장된 키워드 검색"/>
          </label>
          <label className="history-filter-select">
            <span className="sr-only">조회 기간</span>
            <select value={historyRange} onChange={e=>{setHistoryRange(e.target.value as typeof historyRange);setHistoryExactDate('');}} aria-label="조회 기간">
              <option value="all">전체 기간</option>
              <option value="today">오늘</option>
              <option value="7">최근 7일</option>
              <option value="30">최근 30일</option>
            </select>
          </label>
          <label className="history-filter-day">
            <span className="sr-only">특정 날짜</span>
            <input type="date" value={historyExactDate} onChange={e=>{setHistoryExactDate(e.target.value);if(e.target.value)setHistoryRange('all');}}
              aria-label="특정 조회 날짜"/>
          </label>
          {historyHasFilter&&<button className="history-reset" onClick={()=>{setHistoryQuery('');setHistoryRange('all');setHistoryExactDate('');}}>초기화</button>}
          <span className="history-filter-count" aria-live="polite">{filteredHistory.length}건 표시</span>
        </div>
        {historyError&&<p className="history-error" role="alert">{historyError}</p>}
        {loadingHistory?<div className="empty-row">검색 기록을 불러오는 중...</div>:
          historyQuery.trim()?(
            filteredHistory.length?<div className="history-search-results history-day-table table-scroll">
              <table>
                <thead><tr><th>선택</th><th>키워드</th><th className="num">월간 검색량</th>
                  <th className="num">30일 블로그 확인</th><th>조회 일시</th><th><span className="sr-only">삭제</span></th></tr></thead>
                <tbody>{filteredHistory.map(h=><tr key={h.id}>
                  <td><input type="checkbox" aria-label={h.keyword+' 비교 선택'} checked={selected.includes(h.id)}
                    onChange={e=>setSelected(p=>e.target.checked?[...p,h.id].slice(-8):p.filter(x=>x!==h.id))}/></td>
                  <td><button className="keyword-button" onClick={()=>openEntry(h)}>{h.keyword}</button></td>
                  <td className="num">{fmt(h.result?.summary?.total)}</td>
                  <td className="num">{fmt(h.result?.summary?.recentCount)}</td>
                  <td className="small-date">{new Date(h.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}</td>
                  <td><button className="icon-button" aria-label={h.keyword+' 기록 삭제'} onClick={()=>void removeHistory(h.id)}><Trash2 size={15}/></button></td>
                </tr>)}</tbody>
              </table>
            </div>:<div className="history-empty">검색 조건에 맞는 기록이 없어요.</div>
          ):
          groupedHistory.length?groupedHistory.map((group,groupIndex)=>{
            const isOpen=dayVisibility[group.date]??(historyHasFilter||groupIndex===0);
            return <section className="history-day-group" key={group.date}>
              <button type="button" className="history-day-heading"
                aria-expanded={isOpen} onClick={()=>setDayVisibility(previous=>({...previous,[group.date]:!isOpen}))}>
                <span className="history-day-name">{isOpen?<ChevronDown size={17}/>:<ChevronRight size={17}/>} {dateHeading(group.date)}</span>
                <span className="history-day-meta">{group.items.length}개 기록</span>
              </button>
              {isOpen&&<div className="history-day-table table-scroll">
                <table>
                  <thead><tr><th>선택</th><th>키워드</th><th className="num">월간 검색량</th>
                    <th className="num">30일 블로그 확인</th><th>조회 시간</th><th><span className="sr-only">삭제</span></th></tr></thead>
                  <tbody>{group.items.map(h=><tr key={h.id}>
                    <td><input type="checkbox" aria-label={h.keyword+' 비교 선택'} checked={selected.includes(h.id)}
                      onChange={e=>setSelected(p=>e.target.checked?[...p,h.id].slice(-8):p.filter(x=>x!==h.id))}/></td>
                    <td><button className="keyword-button" onClick={()=>openEntry(h)}>{h.keyword}</button></td>
                    <td className="num">{fmt(h.result?.summary?.total)}</td>
                    <td className="num">{fmt(h.result?.summary?.recentCount)}</td>
                    <td className="small-date">{new Date(h.created_at).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'})}</td>
                    <td><button className="icon-button" aria-label={h.keyword+' 기록 삭제'} onClick={()=>void removeHistory(h.id)}><Trash2 size={15}/></button></td>
                  </tr>)}</tbody>
                </table>
              </div>}
            </section>;
          }):<div className="history-empty">{historyHasFilter?'검색 조건에 맞는 기록이 없어요.':'아직 검색 기록이 없어요.'}</div>}
        {historyHasMore&&<div className="history-load-more">
          <button className="ghost" disabled={loadingHistory||loadingMore} onClick={()=>void loadHistory(true)}>
            {loadingMore?<LoaderCircle size={15} className="rotating"/>:<History size={15}/>} 이전 기록 100개 더 불러오기
          </button>
          <span>검색·기간 필터는 불러온 기록에 적용됩니다.</span>
        </div>}
      </section>
      <div className="section-row"><h2>선택 키워드 비교 <small>{compare.length}개</small></h2><button className="ghost" disabled={compare.length<2} onClick={()=>exportCSV('keyword-comparison.csv',['키워드','PC','모바일','월 검색량','30일 블로그 확인 건수','블로그 전체 검색 결과','카페 전체 검색 결과'],compare.map(c=>[c.keyword,c.result.summary.pc,c.result.summary.mobile,c.result.summary.total,c.result.summary.recentCount,c.result.summary.blogTotal,c.result.summary.cafeTotal]))}><Download size={15}/> 비교표 CSV</button></div>
      <section className="panel"><div className="table-scroll"><table><thead><tr><th>키워드</th><th>PC</th><th>모바일</th><th>월 검색량</th><th>30일 블로그 확인</th><th>블로그 전체 검색 결과</th><th>카페 전체 검색 결과</th></tr></thead><tbody>{compare.length>=2?compare.map(c=><tr key={c.id}><td className="keyword-name">{c.keyword}</td><td className="num">{fmt(c.result.summary.pc)}</td><td className="num">{fmt(c.result.summary.mobile)}</td><td className="num strong-num">{fmt(c.result.summary.total)}</td><td className="num">{fmt(c.result.summary.recentCount)}</td><td className="num">{fmt(c.result.summary.blogTotal)}</td><td className="num">{fmt(c.result.summary.cafeTotal)}</td></tr>):<tr><td colSpan={7} className="empty-row">검색 기록에서 키워드 2~8개를 체크하세요.</td></tr>}</tbody></table></div></section>
      <p className="small-note"><ArrowUpDown size={14}/> 기록은 로그인한 계정에만 저장됩니다. 검색 이력 다시 보기와 비교는 하루 검색 횟수를 차감하지 않습니다.</p>
    </>}
    </div>
    </div>
    </main>
  </div>;
}
