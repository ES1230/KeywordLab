import type { Metadata } from 'next';
import './globals.css';

export const metadata:Metadata={
  title:'KeywordLab | 키워드 분석',
  description:'네이버 키워드 검색량과 블로그 콘텐츠를 분석하는 도구'
};
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="ko"><body>{children}</body></html>;
}
