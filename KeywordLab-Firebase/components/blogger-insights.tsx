'use client';
import { useMemo, useState } from 'react';
import { Check, Copy, Lightbulb, Monitor, Search, Smartphone, TrendingUp } from 'lucide-react';
import type { SearchResult } from '@/lib/keyword';

const number=(value:number|null|undefined)=>value==null?'—':value.toLocaleString('ko-KR');
function interestDirection(values:SearchResult['trend']['monthly']){
  if(values.length<6)return null;
  const sorted=values.slice(-6);
  const previous=sorted.slice(0,3).reduce((sum,item)=>sum+item.value,0)/3;
  const recent=sorted.slice(3).reduce((sum,item)=>sum+item.value,0)/3;
  if(!Number.isFinite(previous)||previous<=0||!Number.isFinite(recent))return null;
  const percent=Math.round((recent/previous-1)*100);
  return {percent,label:percent>=15?'상승 흐름':percent<=-15?'하락 흐름':'비슷한 수준'};
}
export default function BloggerInsights({result,onAnalyze}:{result:SearchResult;onAnalyze:(keyword:string)=>void}){
  const [copied,setCopied]=useState('');
  const mobileShare=result.summary.total&&result.summary.mobile!==null
    ?Math.round(result.summary.mobile/result.summary.total*100):null;
  const direction=interestDirection(result.trend.monthly);
  const related=useMemo(()=>result.related
    .filter(item=>item.keyword!==result.keyword&&item.total!==null&&item.total>0)
    .sort((a,b)=>(b.total??0)-(a.total??0))
    .slice(0,6),[result]);
  const name=result.keyword.trim();
  const ideas=[
    name+' 핵심 정리 | 알아두면 좋은 정보',
    name+' 비교 전 확인할 5가지',
    name+' 선택 전에 체크할 포인트',
  ];
  async function copy(value:string){
    try{await navigator.clipboard.writeText(value);setCopied(value);}
    catch{window.prompt('아래 문구를 복사해 주세요',value);}
  }
  const mobileTip=mobileShare===null
    ?'모바일·PC 검색 비율을 확인할 데이터가 없어요.'
    :mobileShare>=60?'모바일 검색이 많은 편이에요. 짧은 문단과 한눈에 보이는 핵심 정보를 고려해 보세요.'
    :mobileShare<=40?'PC 검색 비중이 상대적으로 높아요. 표와 상세 비교가 읽기 편한지 확인해 보세요.'
    :'PC와 모바일 검색이 모두 있어요. 모바일에서 읽기 편한 구성을 기본으로 준비해 보세요.';
  return <section className="panel blogger-planner" aria-label="블로그 포스팅 기획">
    <div className="planner-heading">
      <div><span className="planner-eyebrow"><Lightbulb size={13}/> BLOGGING WORKSPACE</span>
        <h2>글쓰기 기획 도우미</h2>
        <p>검색한 키워드의 실제 조회 데이터를 바탕으로 포스팅 방향을 정리해요.</p>
      </div>
      <span className="planner-tag">키워드 · 글감 탐색</span>
    </div>
    <div className="planner-grid">
      <div className="planner-stat">
        <span className="planner-icon"><Smartphone size={18}/></span>
        <small>모바일 검색 비중</small>
        <strong>{mobileShare===null?'—':mobileShare+'%'}</strong>
        <p>{mobileTip}</p>
      </div>
      <div className="planner-stat">
        <span className="planner-icon"><TrendingUp size={18}/></span>
        <small>최근 검색 관심 흐름</small>
        <strong className="planner-text-stat">{direction?direction.label:'추가 분석 후 표시'}</strong>
        <p>{direction?'최근 3개 월간 상대 지수 평균이 이전 3개월보다 '+Math.abs(direction.percent)+'% '+(direction.percent>0?'높아요.':direction.percent<0?'낮아요.':'차이가 없어요.'):'12개월 검색 트렌드가 확보되면 참고 흐름을 보여줘요.'}</p>
      </div>
      <div className="planner-stat">
        <span className="planner-icon"><Monitor size={18}/></span>
        <small>월간 추정 검색량</small>
        <strong>{number(result.summary.total)}</strong>
        <p>네이버 검색광고의 월간 PC·모바일 합산 추정치예요.</p>
      </div>
    </div>
    <div className="planner-sections">
      <div className="planner-section">
        <div className="planner-section-head"><h3>함께 살펴볼 연관 키워드</h3><span>검색량 순 · 최대 6개</span></div>
        {related.length?<div className="planner-terms">{related.map(item=><div className="planner-term" key={item.keyword}>
          <button type="button" className="planner-term-name" title="다시 분석하면 검색 횟수가 차감됩니다." onClick={()=>onAnalyze(item.keyword)}><Search size={13}/>{item.keyword}</button>
          <small>{number(item.total)}/월</small>
          <button type="button" className="planner-copy" title="키워드 복사" aria-label={item.keyword+' 복사'} onClick={()=>void copy(item.keyword)}>{copied===item.keyword?<Check size={14}/>:<Copy size={14}/>}</button>
        </div>)}</div>:<p className="planner-placeholder">현재 확인 가능한 연관 키워드가 없어요.</p>}
        <p className="planner-hint">다른 키워드를 클릭하면 새로 분석해요(일반 사용자 1회 차감).</p>
      </div>
      <div className="planner-section">
        <div className="planner-section-head"><h3>포스팅 제목 초안</h3><span>자동 템플릿 · 복사 가능</span></div>
        <div className="planner-titles">{ideas.map((title,index)=><div className="planner-title" key={index}>
          <span>{index+1}</span><p>{title}</p>
          <button type="button" className="planner-copy" aria-label={'제목 초안 '+(index+1)+' 복사'} onClick={()=>void copy(title)}>{copied===title?<Check size={15}/>:<Copy size={15}/>}</button>
        </div>)}</div>
        <p className="planner-hint">제목은 AI가 아닌 문구 템플릿이에요. 사실관계와 실제 글 내용에 맞게 수정해 사용해 주세요.</p>
      </div>
    </div>
    <div className="planner-disclaimer">검색 관심도는 상대 지수이며, 블로그 경쟁도·상위 노출 가능성을 보장하는 점수가 아닙니다. 최근 30일 블로그 건수는 조회 가능한 검색 결과의 표본만 확인합니다.</div>
  </section>;
}
